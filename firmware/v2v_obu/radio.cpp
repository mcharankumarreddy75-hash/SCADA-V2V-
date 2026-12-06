// SX1281 radio driver. RadioLib 8.0.0 API (see Phase 4 notes):
//   begin(const ConfigLoRa_t&) with Hz/Hz units, CR given as 5 = 4/5,
//   setDio1Action(fn) for the IRQ, setRfSwitchPins(rxEn, txEn), readData() returns
//   RADIOLIB_ERR_CRC_MISMATCH on a hardware CRC error (data still filled in).
// RadioLib.h warns (#warning, -Wcpp) whenever USB CDC is enabled, which the required
// FQBN (usb=CDCgen) always does. Debug output is not used, so the warning is silenced here only.
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wcpp"
#include <RadioLib.h>
#pragma GCC diagnostic pop
#include <string.h>
#include <math.h>
#include "radio.h"

static Module radio_mod(PIN_RF_NSS, PIN_RF_DIO1, PIN_RF_NRST, PIN_RF_BUSY);
static SX1281 radio_chip(&radio_mod);

static volatile bool rf_flag = false;   // set by DIO1 ISR (RX done or TX done)
static bool ok = false;
static bool enabled = true;
static uint32_t tx_count = 0;
static uint32_t crc_count = 0;

typedef struct {
    bool            used;
    v2v_packet_t    pkt;
    uint8_t         copies_left;
    uint32_t        queued_ms;
    uint32_t        next_ms;
} event_entry_t;

static event_entry_t events[RADIO_EVENT_QUEUE_SIZE];

// non-blocking transmit state (see start_tx / tx_poll below)
static bool tx_busy = false;
static uint32_t tx_start_ms = 0;
static uint32_t tx_timeout_ms = 0;
static v2v_packet_t tx_fifo[RADIO_TX_FIFO_SIZE];
static uint8_t tx_head = 0;
static uint8_t tx_len = 0;
static uint32_t tx_drops = 0;

void radio_isr() {
    rf_flag = true;
}

bool radio_init() {
    ok = false;
    radio_chip.setRfSwitchPins(PIN_RF_RXEN, PIN_RF_TXEN);

    ConfigLoRa_t cfg;
    cfg.frequency = RADIOLIB_UNIT_MEGA_FLT(RF_FREQ_MHZ);   // Hz
    cfg.bandwidth = RADIOLIB_UNIT_KILO_FLT(RF_BW_KHZ);     // Hz (812.5 kHz)
    cfg.spreadingFactor = RF_SF;
    cfg.codingRate = RF_CR;                                 // 5 = 4/5
    cfg.syncWord = RADIOLIB_SX128X_SYNC_WORD_PRIVATE;
    cfg.power = RF_CHIP_POWER_DBM;
    cfg.preambleLength = RF_PREAMBLE;

    int16_t st = radio_chip.begin(cfg);
    if (st != RADIOLIB_ERR_NONE) return false;

    radio_chip.setDio1Action(radio_isr);
    // TX timeout as in RadioLib transmit(): base + RADIO_TX_TIMEOUT_TOA_X x time on air
    tx_timeout_ms = RADIO_TX_TIMEOUT_BASE_MS +
                    (uint32_t)(radio_chip.getTimeOnAir(RADIO_PAYLOAD_LEN) * RADIO_TX_TIMEOUT_TOA_X / 1000);
    tx_busy = false;
    tx_len = 0;
    randomSeed(micros());
    rf_flag = false;
    st = radio_chip.startReceive();
    if (st != RADIOLIB_ERR_NONE) return false;
    ok = true;
    return true;
}

bool radio_ok() {
    return ok;
}

// Reads the packet waiting in the chip. Caller must already have checked rf_flag.
static bool read_packet(radio_rx_t *rx) {
    size_t plen = radio_chip.getPacketLength();          // must precede readData()
    rx->rssi_dbm = (int16_t)lroundf(radio_chip.getRSSI());
    rx->snr_cdb = (int16_t)lroundf(radio_chip.getSNR() * 10.0f);
    uint8_t buf[RADIO_PAYLOAD_LEN];
    size_t want = plen;
    if (want > RADIO_PAYLOAD_LEN) want = RADIO_PAYLOAD_LEN;
    int16_t st = radio_chip.readData(buf, want);
    radio_chip.startReceive();
    if (st == RADIOLIB_ERR_CRC_MISMATCH) {
        crc_count++;
        return false;
    }
    if (st != RADIOLIB_ERR_NONE) return false;
    memcpy(rx->data, buf, want);
    rx->len = want;
    return true;
}

// A packet that arrived just before a transmit is read out first and kept here, so the
// TX-done flag below cannot discard it. radio_service() returns it on its next call.
static radio_rx_t pending_rx;
static bool pending_valid = false;

// Non-blocking transmit. RadioLib's transmit() is startTransmit() plus a busy-wait on DIO1 for the
// whole time on air (~12 ms per packet), which held up the 100 Hz loop. Here the transmit is started
// and the loop goes on; radio_service() finishes it when DIO1 reports TX done (or after the same
// timeout RadioLib uses) and puts the chip back in receive. Packets sent meanwhile wait in a small FIFO.
// (TX state is declared at the top of the file.)

static bool start_tx(const v2v_packet_t *pkt) {
    if (rf_flag) {                                         // unread RX waiting (§S7.3)
        rf_flag = false;
        if (!pending_valid) pending_valid = read_packet(&pending_rx);
    }
    radio_chip.standby();
    rf_flag = false;
    int16_t st = radio_chip.startTransmit((const uint8_t *)pkt, RADIO_PAYLOAD_LEN);
    if (st != RADIOLIB_ERR_NONE) {
        radio_chip.startReceive();
        return false;
    }
    tx_busy = true;
    tx_start_ms = millis();
    return true;
}

// Finishes the running transmit once DIO1 rose (TX done) or the timeout passed. Reads millis() itself:
// the caller's loop time can be older than tx_start_ms, which would wrap and end the TX at once.
static void tx_poll(void) {
    if (!tx_busy) return;
    bool done = rf_flag;                                   // in TX, DIO1 means TX done
    if (!done && (uint32_t)(millis() - tx_start_ms) <= tx_timeout_ms) return;
    rf_flag = false;
    radio_chip.finishTransmit();                           // clears IRQ, standby (RF switch off)
    tx_busy = false;
    if (done) tx_count++;
    radio_chip.startReceive();
}

// Starts the next queued packet when the radio is free.
static void tx_kick(void) {
    while (!tx_busy && tx_len > 0) {
        v2v_packet_t p = tx_fifo[tx_head];
        tx_head = (uint8_t)((tx_head + 1) % RADIO_TX_FIFO_SIZE);
        tx_len--;
        if (enabled) start_tx(&p);                         // below cut-off: queued packets dropped
    }
}

bool radio_send(const v2v_packet_t *pkt) {
    if (!ok || !enabled || pkt == NULL) return false;
#if !RADIO_TX_NONBLOCKING
    // original Phase 4 behaviour: blocking transmit (~12 ms), then back to receive
    if (rf_flag) {                                         // unread RX waiting (§S7.3)
        rf_flag = false;
        if (!pending_valid) pending_valid = read_packet(&pending_rx);
        else radio_chip.startReceive();                    // one slot only; newer packet is lost
    }
    int16_t st = radio_chip.transmit((const uint8_t *)pkt, RADIO_PAYLOAD_LEN);
    rf_flag = false;                                       // DIO1 also rose for TX-done: discard that edge
    radio_chip.startReceive();
    if (st != RADIOLIB_ERR_NONE) return false;
    tx_count++;
    return true;
#endif
    tx_poll();
    if (!tx_busy && tx_len == 0) return start_tx(pkt);
    if (tx_len >= RADIO_TX_FIFO_SIZE) {                    // full: this packet is dropped
        tx_drops++;
        return false;
    }
    tx_fifo[(tx_head + tx_len) % RADIO_TX_FIFO_SIZE] = *pkt;
    tx_len++;
    return true;
}

void radio_queue_event(const v2v_packet_t *pkt, uint32_t now_ms) {
    int slot = -1;
    uint32_t oldest_age = 0;
    for (int i = 0; i < RADIO_EVENT_QUEUE_SIZE; i++) {
        if (!events[i].used) { slot = i; break; }
        uint32_t age = now_ms - events[i].queued_ms;      // unsigned: wrap-safe
        if (slot < 0 || age > oldest_age) { slot = i; oldest_age = age; }
    }
    if (slot < 0) return;
    events[slot].used = true;
    events[slot].pkt = *pkt;
    events[slot].copies_left = EVENT_COPIES;
    events[slot].queued_ms = now_ms;
    events[slot].next_ms = now_ms;                         // first copy due now
}

bool radio_service(uint32_t now_ms, radio_rx_t *rx) {
    bool got = false;
    if (!ok) return false;

    tx_poll();
    tx_kick();

    if (pending_valid && rx != NULL) {                     // packet saved by radio_send()
        *rx = pending_rx;
        pending_valid = false;
        got = true;
    } else if (rf_flag && !tx_busy) {                      // while transmitting, DIO1 is TX done
        rf_flag = false;
        if (rx != NULL) got = read_packet(rx);
        else { radio_chip.startReceive(); }
    }

    // One due event copy per call (queued behind a running transmit, never waited for).
    for (int i = 0; i < RADIO_EVENT_QUEUE_SIZE; i++) {
        event_entry_t *e = &events[i];
        if (!e->used) continue;
        if ((int32_t)(now_ms - e->next_ms) < 0) continue;  // not due yet
        radio_send(&e->pkt);                                // copy consumed even if disabled
        e->copies_left--;
        if (e->copies_left == 0) {
            e->used = false;
        } else {
            uint32_t gap = (uint32_t)random(EVENT_GAP_MIN_MS, EVENT_GAP_MAX_MS + 1);
            e->next_ms = now_ms + gap;
        }
        break;
    }
    return got;
}

void radio_set_enabled(bool en) {
    enabled = en;
}

uint32_t radio_tx_total() {
    return tx_count;
}

uint32_t radio_tx_drops() {
    return tx_drops;
}

bool radio_tx_busy() {
    return tx_busy;
}

uint32_t radio_crc_errors() {
    return crc_count;
}

void radio_count_crc_error() {
    crc_count++;
}

uint32_t radio_time_on_air_us() {
    return (uint32_t)radio_chip.getTimeOnAir(RADIO_PAYLOAD_LEN);
}
