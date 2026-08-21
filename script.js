// ==========================================
// TRINETRA / PARKCENTRICS — FRONTEND SCRIPT
// ==========================================

// ==========================================
// PARKING CONFIGURATION
// ==========================================

const ZONES = ['1', '2', '3'];
const SLOTS_PER_ZONE = 8;
const TOTAL_SLOTS = ZONES.length * SLOTS_PER_ZONE;

// ==========================================
// API / HARDWARE CONFIG
// ==========================================

// Backend API
const API_URL = 'http://localhost:8080/status';

// Python WebSocket hardware bridge
const WS_URL = 'ws://127.0.0.1:8080';

// ==========================================
// ZONE RATES
// ==========================================

const ZONE_RATES = {
    '1': 5,
    '2': 3,
    '3': 1
};

// ==========================================
// STATE
// ==========================================

let parkingState = {};
let occupancyHistory = [];
let chartInstance = null;
let revChartInstance = null;
let distChartInstance = null;
let activeCars = [];
let pricingDisplayCarId = null;
let isQuickPark = false;
let isProcessingEntry = false;

let ws = null;
let wsReconnectTimer = null;

let lastHardwareStatus = null;


// ==========================================
// CAR MODEL
// ==========================================

class Car {

    constructor(id) {

        this.id = id;
        this.entryTime = new Date();
        this.zone = null;

    }

}


// ==========================================
// INITIALIZATION
// ==========================================

function init() {

    console.log('[Dashboard] Initializing TRINETRA...');

    updateTime();

    setInterval(updateTime, 1000);

    initNavigation();

    initGrid();

    initChart();

    // ======================================
    // API CONNECTION
    // ======================================

    fetchParkingStatus();

    // Check API every 2 seconds
    setInterval(fetchParkingStatus, 2000);

    // ======================================
    // QUICK PARK
    // ======================================

    const quickParkToggle =
        document.getElementById('quick-park-toggle');

    if (quickParkToggle) {

        quickParkToggle.addEventListener('change', (e) => {

            isQuickPark = e.target.checked;

            const reason =
                document.getElementById('rec-reason');

            if (reason) {

                if (isQuickPark) {

                    reason.innerText =
                        'Quick Park active: Prioritizing Exit proximity (Zone 3).';

                } else {

                    reason.innerText =
                        'Awaiting vehicle...';

                }

            }

        });

    }

    // ======================================
    // ANALYTICS
    // ======================================

    setInterval(() => {

        updateAnalytics();

    }, 2500);

    // ======================================
    // PRICING PANEL
    // ======================================

    updatePricingPanelRandomTick();

    setInterval(
        updatePricingPanelRandomTick,
        1000
    );

    // ======================================
    // ARDUINO WEBSOCKET
    // ======================================

    initHardwareBridge();

}


// ==========================================
// API CONNECTION
// ==========================================

async function fetchParkingStatus() {

    try {

        console.log(
            '[API] Requesting:',
            API_URL
        );

        const response = await fetch(API_URL, {
            cache: 'no-store'
        });

        if (!response.ok) {

            throw new Error(
                `HTTP error: ${response.status}`
            );

        }

        const data = await response.json();
        if (data['1-1'] !== undefined) {
    const status = normalizeHardwareStatus(data['1-1']);

    console.log(`[API] 1-1 → ${status}`);

    handleHardwareSlotUpdate('1-1', status);
}

        console.log(
            '[API] Parking Status:',
            data
        );

        // ==================================
        // POSSIBLE RESPONSE FORMAT 1
        // { slotA1: "OCCUPIED" }
        // ==================================

        if (
            data.slotA1 !== undefined &&
            data.slotA1 !== null
        ) {

            const status =
                normalizeHardwareStatus(
                    data.slotA1
                );

            console.log(
                `[API] slotA1 → ${status}`
            );

            handleHardwareSlotUpdate(
                '1-1',
                status
            );

        }

        // ==================================
        // POSSIBLE RESPONSE FORMAT 2
        // { slot: "1-1", status: "OCCUPIED" }
        // ==================================

        if (
            data.slot !== undefined &&
            data.status !== undefined
        ) {

            const slot =
                String(data.slot);

            const status =
                normalizeHardwareStatus(
                    data.status
                );

            console.log(
                `[API] ${slot} → ${status}`
            );

            handleHardwareSlotUpdate(
                slot,
                status
            );

        }

        // ==================================
        // POSSIBLE RESPONSE FORMAT 3
        // { status: "OCCUPIED" }
        // ==================================

        if (
            data.status !== undefined &&
            data.slot === undefined &&
            data.slotA1 === undefined
        ) {

            const status =
                normalizeHardwareStatus(
                    data.status
                );

            console.log(
                `[API] Default slot 1-1 → ${status}`
            );

            handleHardwareSlotUpdate(
                '1-1',
                status
            );

        }

        // ==================================
        // API CONNECTED
        // ==================================

        setNetworkUI(true);

    }

    catch (error) {

        console.error(
            '[API ERROR] Could not connect to parking API:',
            error
        );

        setNetworkUI(false);

    }

}


// ==========================================
// NETWORK UI
// ==========================================

function setNetworkUI(isConnected) {

    const latText =
        document.getElementById('lat-text');

    const latInd =
        document.getElementById('lat-ind');

    if (!latText || !latInd) {

        return;

    }

    if (isConnected) {

        latText.innerHTML =
            'Network API: <span style="color:var(--color-green);font-weight:700">CONNECTED</span>';

        latInd.className =
            'h-indicator green';

    } else {

        latText.innerHTML =
            'Network API: <span style="color:var(--color-red);font-weight:700">DISCONNECTED</span>';

        latInd.className =
            'h-indicator red';

    }

}


// ==========================================
// HARDWARE BRIDGE — ARDUINO WEBSOCKET
// ==========================================

function initHardwareBridge() {

    if (
        ws &&
        (
            ws.readyState === WebSocket.OPEN ||
            ws.readyState === WebSocket.CONNECTING
        )
    ) {

        console.log(
            '[Dashboard] WebSocket already connected/connecting.'
        );

        return;

    }

    console.log(
        `[Dashboard] Connecting to Hardware Bridge → ${WS_URL}`
    );

    try {

        ws = new WebSocket(WS_URL);

        // ==================================
        // CONNECTED
        // ==================================

        ws.onopen = () => {

            console.log(
                '%c[Dashboard] SUCCESS: Connected to Hardware Bridge',
                'color:#00ff88;font-weight:bold'
            );

            updateSerialUI(true);

            addSensorFeed(
                'WEBSOCKET: CONNECTED'
            );

        };


        // ==================================
        // MESSAGE
        // ==================================

        ws.onmessage = (event) => {

            try {

                console.log(
                    '[WS RAW]:',
                    event.data
                );

                const data =
                    JSON.parse(event.data);

                console.log(
                    '[WS INCOMING]:',
                    data
                );

                // ==================================
                // SENSOR FEED
                // ==================================

                addSensorFeedFromData(data);


                // ==================================
                // INIT STATUS
                // ==================================

                if (
                    data.type === 'INIT_STATUS'
                ) {

                    updateSerialUI(
                        Boolean(data.serial_ready)
                    );

                }


                // ==================================
                // SERIAL STATUS
                // ==================================

                if (
                    data.type === 'SERIAL_STATUS'
                ) {

                    updateSerialUI(
                        Boolean(data.connected)
                    );

                }


                // ==================================
                // HEARTBEAT
                // ==================================

                if (
                    data.type === 'HEARTBEAT'
                ) {

                    updateSerialUI(
                        Boolean(data.serial_ready)
                    );

                }


                // ==================================
                // SENSOR UPDATE
                // ==================================

                if (
                    data.type === 'SENSOR_UPDATE'
                ) {

                    const slot =
                        data.slot || '1-1';

                    const status =
                        normalizeHardwareStatus(
                            data.status
                        );

                    console.log(
                        `[Hardware] ${slot} → ${status}`
                    );

                    handleHardwareSlotUpdate(
                        slot,
                        status
                    );

                }


                // ==================================
                // DIRECT STATUS MESSAGE
                // ==================================

                if (
                    data.slot &&
                    data.status &&
                    !data.type
                ) {

                    handleHardwareSlotUpdate(
                        String(data.slot),
                        normalizeHardwareStatus(
                            data.status
                        )
                    );

                }

            }

            catch (err) {

                console.error(
                    '[WS ERROR] Failed to parse message:',
                    err
                );

            }

        };


        // ==================================
        // CLOSED
        // ==================================

        ws.onclose = () => {

            console.warn(
                '[Dashboard] Hardware Bridge disconnected.'
            );

            updateSerialUI(false);

            addSensorFeed(
                'CONNECTION LOST'
            );

            ws = null;

            if (!wsReconnectTimer) {

                wsReconnectTimer =
                    setTimeout(() => {

                        wsReconnectTimer = null;

                        initHardwareBridge();

                    }, 5000);

            }

        };


        // ==================================
        // ERROR
        // ==================================

        ws.onerror = (err) => {

            console.error(
                '[WS ERROR]',
                err
            );

            updateSerialUI(false);

        };

    }

    catch (error) {

        console.error(
            '[Dashboard] WebSocket unavailable:',
            error
        );

        updateSerialUI(false);

    }

}


// ==========================================
// NORMALIZE HARDWARE STATUS
// ==========================================

function normalizeHardwareStatus(status) {

    if (
        status === undefined ||
        status === null
    ) {

        return 'VACANT';

    }

    const value =
        String(status)
            .trim()
            .toUpperCase();

    if (
        value === 'OCCUPIED'
    ) {

        return 'OCCUPIED';

    }

    if (
        value === 'VACANT' ||
        value === 'FREE' ||
        value === 'AVAILABLE'
    ) {

        return 'VACANT';

    }

    // Backend sends 1/0
    if (value === '1') {

        return 'OCCUPIED';

    }

    if (value === '0') {

        return 'VACANT';

    }

    return value;

}


// ==========================================
// SERIAL UI
// ==========================================

function updateSerialUI(isConnected) {

    const serText =
        document.getElementById('ser-text');

    const serInd =
        document.getElementById('ser-ind');

    if (!serText || !serInd) {

        return;

    }

    if (isConnected) {

        serText.innerHTML =
            'Arduino Serial: <span style="color:var(--color-green);font-weight:700">CONNECTED</span>';

        serInd.className =
            'h-indicator green';

    } else {

        serText.innerHTML =
            'Arduino Serial: <span style="color:var(--color-red);font-weight:700">OFFLINE</span>';

        serInd.className =
            'h-indicator red';

    }

}


// ==========================================
// SENSOR FEED
// ==========================================

function addSensorFeed(message) {

    const feed =
        document.getElementById('sensor-feed');

    if (!feed) {

        return;

    }

    const time =
        new Date().toLocaleTimeString(
            [],
            {
                hour12: false,
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            }
        );

    feed.innerHTML =
        `<div>
            <span style="opacity:0.5">[${time}]</span>
            ${message}
        </div>` +
        feed.innerHTML;

    while (feed.children.length > 10) {

        feed.removeChild(
            feed.lastChild
        );

    }

}


function addSensorFeedFromData(data) {

    let msg =
        data.type || 'UNKNOWN';

    if (
        data.type === 'SENSOR_UPDATE'
    ) {

        msg =
            `${data.slot || '1-1'}:${data.status}`;

    }

    if (
        data.type === 'SERIAL_STATUS'
    ) {

        msg =
            `SERIAL:${data.connected ? 'READY' : 'LOST'}`;

    }

    addSensorFeed(msg);

}


// ==========================================
// MANUAL HARDWARE SIMULATION
// ==========================================

function simulateHardwareA1() {

    console.log(
        '[SIM] Triggering 1-1 OCCUPIED'
    );

    addSensorFeed(
        '1-1:OCCUPIED (Manual)'
    );

    handleHardwareSlotUpdate(
        '1-1',
        'OCCUPIED'
    );

}


// ==========================================
// HANDLE HARDWARE / API SLOT UPDATE
// ==========================================

function handleHardwareSlotUpdate(
    slotId,
    status
) {

    if (!slotId) {

        return;

    }

    const slotEl =
        document.getElementById(
            `slot-${slotId}`
        );

    const zone =
        String(slotId).charAt(0);

    const slotObj =
        parkingState[zone] &&
        parkingState[zone].find(
            s => s.id === slotId
        );

    if (!slotEl || !slotObj) {

        console.warn(
            `[Slot Update] Slot ${slotId} not found.`
        );

        return;

    }

    const normalizedStatus =
        normalizeHardwareStatus(status);

    const isOccupied =
        normalizedStatus === 'OCCUPIED';

    console.log(
        `[Slot Update] ${slotId} = ${normalizedStatus}`
    );


    // ======================================
    // OCCUPIED
    // ======================================

    if (
        isOccupied &&
        !slotObj.occupied
    ) {

        const liveCar =
            new Car(
                generatePlate()
            );

        liveCar.zone =
            slotObj.zone;

        slotObj.occupied =
            true;

        slotObj.car =
            liveCar;

        activeCars.push(
            liveCar
        );

        slotEl.classList.add(
            'occupied'
        );

        updateDetectionOccupiedUI(
            slotId,
            liveCar
        );

        console.log(
            `[Hardware Action] ${slotId} marked OCCUPIED`
        );

    }


    // ======================================
    // VACANT
    // ======================================

    else if (
        !isOccupied &&
        slotObj.occupied
    ) {

        if (slotObj.car) {

            showPricingReceipt(
                slotObj.car
            );

            const carIndex =
                activeCars.findIndex(
                    car =>
                        car.id ===
                        slotObj.car.id
                );

            if (carIndex > -1) {

                activeCars.splice(
                    carIndex,
                    1
                );

            }

        }

        slotObj.occupied =
            false;

        slotObj.car =
            null;

        slotEl.classList.remove(
            'occupied'
        );

        updateDetectionVacantUI(
            slotId
        );

        console.log(
            `[Hardware Action] ${slotId} marked VACANT`
        );

    }


    // ======================================
    // NO CHANGE
    // ======================================

    else {

        console.log(
            `[Slot Update] ${slotId} already ${
                isOccupied
                    ? 'OCCUPIED'
                    : 'VACANT'
            }`
        );

    }

    lastHardwareStatus =
        normalizedStatus;

    updateAnalytics();

}


// ==========================================
// DETECTION UI — OCCUPIED
// ==========================================

function updateDetectionOccupiedUI(
    slotId,
    car
) {

    const detPlate =
        document.getElementById(
            'det-plate'
        );

    const detStatus =
        document.getElementById(
            'det-status'
        );

    const detSlot =
        document.getElementById(
            'det-slot'
        );

    if (detPlate) {

        detPlate.innerText =
            car.id;

    }

    if (detStatus) {

        detStatus.innerText =
            `Vehicle detected in ${slotId}`;

        detStatus.className =
            'det-status text-red';

    }

    if (detSlot) {

        detSlot.innerText =
            `OCCUPIED: ${slotId}`;

    }

    glowPanel(
        'det-panel'
    );

}


// ==========================================
// DETECTION UI — VACANT
// ==========================================

function updateDetectionVacantUI(
    slotId
) {

    const detPlate =
        document.getElementById(
            'det-plate'
        );

    const detStatus =
        document.getElementById(
            'det-status'
        );

    const detSlot =
        document.getElementById(
            'det-slot'
        );

    if (detPlate) {

        detPlate.innerText =
            'GATE IDLE';

    }

    if (detStatus) {

        detStatus.innerText =
            `${slotId} now vacant.`;

        detStatus.className =
            'det-status text-green';

    }

    if (detSlot) {

        detSlot.innerText =
            '-';

    }

}


// ==========================================
// NAVIGATION
// ==========================================

function initNavigation() {

    const navItems =
        document.querySelectorAll(
            '.nav-item'
        );

    const sections =
        document.querySelectorAll(
            '.page-section'
        );

    const pageTitle =
        document.getElementById(
            'page-title'
        );

    navItems.forEach(
        item => {

            item.addEventListener(
                'click',
                (e) => {

                    e.preventDefault();

                    navItems.forEach(
                        nav =>
                            nav.classList.remove(
                                'active'
                            )
                    );

                    sections.forEach(
                        sec =>
                            sec.classList.add(
                                'hidden'
                            )
                    );

                    item.classList.add(
                        'active'
                    );

                    const targetId =
                        item.getAttribute(
                            'data-target'
                        );

                    const target =
                        document.getElementById(
                            targetId
                        );

                    if (target) {

                        target.classList.remove(
                            'hidden'
                        );

                    }

                    const cleanName =
                        item.textContent
                            .replace(
                                /[\u{1F300}-\u{1FAFF}]/gu,
                                ''
                            )
                            .trim();

                    if (
                        targetId ===
                        'sec-dashboard'
                    ) {

                        if (pageTitle) {

                            pageTitle.innerText =
                                'Real-Time Operations';

                        }

                    } else {

                        if (pageTitle) {

                            pageTitle.innerText =
                                cleanName;

                        }

                    }

                    if (
                        targetId ===
                        'sec-analytics' &&
                        !revChartInstance
                    ) {

                        initSecondaryCharts();

                    }

                }
            );

        }
    );

}


// ==========================================
// CLOCK
// ==========================================

function updateTime() {

    const now =
        new Date();

    const currentTime =
        document.getElementById(
            'current-time'
        );

    if (!currentTime) {

        return;

    }

    currentTime.innerText =
        now.toLocaleString(
            'en-US',
            {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            }
        );

}


// ==========================================
// INITIALIZE PARKING GRID
// ==========================================

function initGrid() {

    ZONES.forEach(
        zone => {

            parkingState[zone] = [];

            const container =
                document.getElementById(
                    `slots-${zone}`
                );

            if (!container) {

                return;

            }

            container.innerHTML = '';

            for (
                let i = 1;
                i <= SLOTS_PER_ZONE;
                i++
            ) {

                const slotId =
                    `${zone}-${i}`;

                const slotData = {

                    id: slotId,

                    zone: zone,

                    occupied: false,

                    car: null

                };

                parkingState[zone].push(
                    slotData
                );

                const slotEl =
                    document.createElement(
                        'div'
                    );

                slotEl.className =
                    'slot';

                slotEl.id =
                    `slot-${slotId}`;

                slotEl.innerText =
                    i;

                container.appendChild(
                    slotEl
                );

            }

        }
    );

    updateAnalytics();

}


// ==========================================
// SIMULATION
// ==========================================

function simulationTick() {

    // Random simulation disabled.
    // Hardware/API controls real status.

    updateAnalytics();

}


// ==========================================
// ARRIVAL PIPELINE
// ==========================================

function handleArrival() {

    if (isProcessingEntry) {

        return;

    }

    isProcessingEntry = true;

    const newCar =
        new Car(
            generatePlate()
        );

    const detPlate =
        document.getElementById(
            'det-plate'
        );

    const detStatus =
        document.getElementById(
            'det-status'
        );

    const detSlot =
        document.getElementById(
            'det-slot'
        );

    if (detPlate) {

        detPlate.innerText =
            newCar.id;

    }

    if (detStatus) {

        detStatus.innerText =
            'Vehicle Authorized. Requesting routing...';

    }

    if (detSlot) {

        detSlot.innerText =
            '-';

    }

    glowPanel(
        'det-panel'
    );

    setTimeout(
        () => {

            const selectedSlot =
                engineRouteRecommendation();

            if (!selectedSlot) {

                if (detStatus) {

                    detStatus.innerText =
                        'Facility FULL. Access Denied.';

                    detStatus.className =
                        'det-status text-red';

                }

                setTimeout(
                    resetDetectionPanel,
                    3000
                );

                return;

            }

            newCar.zone =
                selectedSlot.zone;

            glowPanel(
                'rec-panel'
            );

            const recZone =
                document.getElementById(
                    'rec-zone'
                );

            if (recZone) {

                recZone.innerText =
                    `Zone ${selectedSlot.zone}`;

            }

            let dist = 20;

            if (selectedSlot.zone === '2') {

                dist = 50;

            }

            if (selectedSlot.zone === '3') {

                dist = 85;

            }

            const zOcc =
                parkingState[
                    selectedSlot.zone
                ]
                    .filter(
                        s => s.occupied
                    )
                    .length;

            let cLvl = 'Low';

            if (zOcc >= 6) {

                cLvl = 'High';

            } else if (zOcc >= 3) {

                cLvl = 'Moderate';

            }

            const recDist =
                document.getElementById(
                    'rec-dist'
                );

            const recCong =
                document.getElementById(
                    'rec-cong'
                );

            const recReason =
                document.getElementById(
                    'rec-reason'
                );

            if (recDist) {

                recDist.innerText =
                    `Walking Dist: ${dist}m`;

            }

            if (recCong) {

                recCong.innerText =
                    `Congestion: ${cLvl}`;

            }

            if (recReason) {

                if (
                    isQuickPark &&
                    selectedSlot.zone === '3'
                ) {

                    recReason.innerText =
                        '⚡ Quick Park directed to Zone 3 (Near Exit).';

                } else {

                    recReason.innerText =
                        `Optimized for ${
                            selectedSlot.zone === '1'
                                ? 'Distance'
                                : 'Availability'
                        }.`;

                }

            }

            drawBlueprintRoute(
                selectedSlot.zone
            );

            if (detStatus) {

                detStatus.innerText =
                    'Routing to slot...';

                detStatus.className =
                    'det-status text-green';

            }

            if (detSlot) {

                detSlot.innerText =
                    `ASSIGNED: ${selectedSlot.id}`;

            }

            setTimeout(
                () => {

                    selectedSlot.occupied =
                        true;

                    selectedSlot.car =
                        newCar;

                    activeCars.push(
                        newCar
                    );

                    const slotEl =
                        document.getElementById(
                            `slot-${selectedSlot.id}`
                        );

                    if (slotEl) {

                        slotEl.classList.add(
                            'occupied'
                        );

                    }

                    showPricingReceipt(
                        newCar
                    );

                    glowPanel(
                        'pricing-panel'
                    );

                    updateAnalytics();

                    setTimeout(
                        resetDetectionPanel,
                        1500
                    );

                },
                1500
            );

        },
        800
    );

}


// ==========================================
// DEPARTURE PIPELINE
// ==========================================

function handleDeparture() {

    const occupiedSlots =
        getAllSlots().filter(
            s => s.occupied
        );

    if (
        occupiedSlots.length === 0
    ) {

        return;

    }

    const randomSlot =
        occupiedSlots[
            Math.floor(
                Math.random() *
                occupiedSlots.length
            )
        ];

    if (randomSlot.car) {

        showPricingReceipt(
            randomSlot.car
        );

        glowPanel(
            'pricing-panel'
        );

        const idx =
            activeCars.findIndex(
                c =>
                    c.id ===
                    randomSlot.car.id
            );

        if (idx > -1) {

            activeCars.splice(
                idx,
                1
            );

        }

    }

    randomSlot.occupied =
        false;

    randomSlot.car =
        null;

    const slotEl =
        document.getElementById(
            `slot-${randomSlot.id}`
        );

    if (slotEl) {

        slotEl.classList.remove(
            'occupied'
        );

    }

    updateAnalytics();

}


// ==========================================
// ROUTING ENGINE
// ==========================================

function engineRouteRecommendation() {

    const availableSlots =
        getAllSlots().filter(
            s => !s.occupied
        );

    if (
        availableSlots.length === 0
    ) {

        return null;

    }

    let targetZone = '1';

    const zoneStats =
        ZONES.map(
            z => ({

                id: z,

                free:
                    parkingState[z]
                        .filter(
                            s => !s.occupied
                        )
                        .length

            })
        );


    // ======================================
    // QUICK PARK
    // ======================================

    if (isQuickPark) {

        if (
            zoneStats.find(
                z => z.id === '3'
            ).free > 0
        ) {

            targetZone = '3';

        }

        else if (
            zoneStats.find(
                z => z.id === '2'
            ).free > 0
        ) {

            targetZone = '2';

        }

        else {

            targetZone = '1';

        }

    }


    // ======================================
    // NORMAL PARK
    // ======================================

    else {

        if (
            zoneStats.find(
                z => z.id === '1'
            ).free > 0
        ) {

            targetZone = '1';

        }

        else if (
            zoneStats.find(
                z => z.id === '2'
            ).free > 0
        ) {

            targetZone = '2';

        }

        else {

            targetZone = '3';

        }

    }


    const targetSlots =
        parkingState[targetZone]
            .filter(
                s => !s.occupied
            );

    if (
        targetSlots.length === 0
    ) {

        return null;

    }

    return targetSlots[
        Math.floor(
            Math.random() *
            targetSlots.length
        )
    ];

}


// ==========================================
// RESET DETECTION PANEL
// ==========================================

function resetDetectionPanel() {

    const detPlate =
        document.getElementById(
            'det-plate'
        );

    const detStatus =
        document.getElementById(
            'det-status'
        );

    const detSlot =
        document.getElementById(
            'det-slot'
        );

    if (detPlate) {

        detPlate.innerText =
            'GATE IDLE';

    }

    if (detStatus) {

        detStatus.innerText =
            'Monitoring entrance.';

        detStatus.className =
            'det-status text-muted';

    }

    if (detSlot) {

        detSlot.innerText =
            '-';

    }

    const routeSvg =
        document.getElementById(
            'route-svg'
        );

    if (routeSvg) {

        routeSvg.innerHTML =
            '<path id="route-path-elem" class="route-path" d="" fill="none"></path>';

    }

    const recZone =
        document.getElementById(
            'rec-zone'
        );

    const recReason =
        document.getElementById(
            'rec-reason'
        );

    const recDist =
        document.getElementById(
            'rec-dist'
        );

    const recCong =
        document.getElementById(
            'rec-cong'
        );

    if (recZone) {

        recZone.innerText =
            '-';

    }

    if (recReason) {

        recReason.innerText =
            'Awaiting vehicle...';

    }

    if (recDist) {

        recDist.innerText =
            '--';

    }

    if (recCong) {

        recCong.innerText =
            '--';

    }

    isProcessingEntry = false;

}


// ==========================================
// BLUEPRINT ROUTE
// ==========================================

function drawBlueprintRoute(zone) {

    const svg =
        document.getElementById(
            'route-svg'
        );

    if (!svg) {

        return;

    }

    let pathObj = '';

    if (zone === '1') {

        pathObj =
            'M30,25 C80,25 150,35 200,35';

    }

    else if (zone === '2') {

        pathObj =
            'M30,25 L30,90 L200,90';

    }

    else {

        pathObj =
            'M30,25 L30,150 L200,150';

    }

    svg.innerHTML = `
        <path
            class="route-path"
            d="${pathObj}">
        </path>

        <circle
            r="4"
            fill="#00D2FF">

            <animateMotion
                dur="1.5s"
                repeatCount="indefinite"
                path="${pathObj}">
            </animateMotion>

        </circle>
    `;

    const bpZone =
        document.getElementById(
            `bp-z-${zone}`
        );

    if (bpZone) {

        bpZone.style.borderColor =
            'var(--color-primary)';

        setTimeout(
            () => {

                bpZone.style.borderColor =
                    'rgba(0,210,255,0.2)';

            },
            2000
        );

    }

}


// ==========================================
// PRICING ENGINE
// ==========================================

function calculatePeakMultiplier(
    currentUtil
) {

    if (currentUtil > 75) {

        return 2.0;

    }

    if (currentUtil > 60) {

        return 1.5;

    }

    return 1.0;

}


// ==========================================
// PRICING RECEIPT
// ==========================================

function showPricingReceipt(car) {

    if (!car) {

        return;

    }

    pricingDisplayCarId =
        car.id;

    const now =
        new Date();

    const msDiff =
        now - car.entryTime;

    const totalSeconds =
        Math.max(
            1,
            Math.floor(
                msDiff / 1000
            )
        );

    const durationMinutes =
        Math.floor(
            totalSeconds / 60
        );

    const durationSeconds =
        totalSeconds % 60;

    const durationText =
        `${durationMinutes}:${String(
            durationSeconds
        ).padStart(2, '0')}`;

    const ratePerMin =
        1.1;

    const finalCharge =
        (
            (totalSeconds / 60) *
            ratePerMin
        ).toFixed(2);

    const peakIndicator =
        document.getElementById(
            'peak-indicator'
        );

    const priceVehicle =
        document.getElementById(
            'price-vehicle'
        );

    const priceZone =
        document.getElementById(
            'price-zone'
        );

    const priceEntry =
        document.getElementById(
            'price-entry'
        );

    const priceDurationTag =
        document.getElementById(
            'price-duration-tag'
        );

    const priceDuration =
        document.getElementById(
            'price-duration'
        );

    const priceCharge =
        document.getElementById(
            'price-charge'
        );

    if (peakIndicator) {

        peakIndicator.innerText =
            'Flat Rate (Rs 1.1/min)';

        peakIndicator.className =
            'p-value peak-badge';

    }

    if (priceVehicle) {

        priceVehicle.innerText =
            car.id;

    }

    if (priceZone) {

        priceZone.innerText =
            `Zone ${car.zone} (Rs 1.1/min)`;

    }

    if (priceEntry) {

        priceEntry.innerText =
            formatTime12(
                car.entryTime
            );

    }

    if (priceDurationTag) {

        priceDurationTag.innerText =
            `Duration: ${durationText}`;

    }

    if (priceDuration) {

        priceDuration.innerText =
            durationText;

    }

    if (priceCharge) {

        priceCharge.innerText =
            `Rs ${finalCharge}`;

    }

}


// ==========================================
// PRICING PANEL TICK
// ==========================================

function updatePricingPanelRandomTick() {

    if (
        activeCars.length === 0
    ) {

        pricingDisplayCarId = null;

        const peakIndicator =
            document.getElementById(
                'peak-indicator'
            );

        const priceVehicle =
            document.getElementById(
                'price-vehicle'
            );

        const priceZone =
            document.getElementById(
                'price-zone'
            );

        const priceEntry =
            document.getElementById(
                'price-entry'
            );

        const priceDurationTag =
            document.getElementById(
                'price-duration-tag'
            );

        const priceDuration =
            document.getElementById(
                'price-duration'
            );

        const priceCharge =
            document.getElementById(
                'price-charge'
            );

        if (peakIndicator) {

            peakIndicator.innerText =
                'Flat Rate (Rs 1.1/min)';

        }

        if (priceVehicle) {

            priceVehicle.innerText =
                '-';

        }

        if (priceZone) {

            priceZone.innerText =
                '-';

        }

        if (priceEntry) {

            priceEntry.innerText =
                '-';

        }

        if (priceDurationTag) {

            priceDurationTag.innerText =
                'Duration: 0:00';

        }

        if (priceDuration) {

            priceDuration.innerText =
                '-';

        }

        if (priceCharge) {

            priceCharge.innerText =
                'Rs 0.00';

        }

        return;

    }

    const activeDisplayCar =
        activeCars.find(
            car =>
                car.id ===
                pricingDisplayCarId
        );

    if (activeDisplayCar) {

        showPricingReceipt(
            activeDisplayCar
        );

        return;

    }

    showPricingReceipt(
        activeCars[0]
    );

}


// ==========================================
// ANALYTICS
// ==========================================

function updateAnalytics() {

    const slots =
        getAllSlots();

    const occupied =
        slots.filter(
            s => s.occupied
        ).length;

    const available =
        TOTAL_SLOTS -
        occupied;

    const util =
        TOTAL_SLOTS === 0
            ? 0
            : Math.round(
                (
                    occupied /
                    TOTAL_SLOTS
                ) * 100
            );

    const valAvailable =
        document.getElementById(
            'val-available'
        );

    const valOccupied =
        document.getElementById(
            'val-occupied'
        );

    const valUtilization =
        document.getElementById(
            'val-utilization'
        );

    if (valAvailable) {

        valAvailable.innerText =
            available;

    }

    if (valOccupied) {

        valOccupied.innerText =
            occupied;

    }

    if (valUtilization) {

        valUtilization.innerText =
            `${util}%`;

    }


    // ======================================
    // ZONE COUNTS
    // ======================================

    const tz1 =
        document.getElementById(
            'tz-1-occ'
        );

    const tz2 =
        document.getElementById(
            'tz-2-occ'
        );

    const tz3 =
        document.getElementById(
            'tz-3-occ'
        );

    if (
        tz1 &&
        parkingState['1']
    ) {

        tz1.innerText =
            parkingState['1']
                .filter(
                    s => s.occupied
                ).length;

    }

    if (
        tz2 &&
        parkingState['2']
    ) {

        tz2.innerText =
            parkingState['2']
                .filter(
                    s => s.occupied
                ).length;

    }

    if (
        tz3 &&
        parkingState['3']
    ) {

        tz3.innerText =
            parkingState['3']
                .filter(
                    s => s.occupied
                ).length;

    }


    // ======================================
    // HISTORY
    // ======================================

    const now =
        new Date();

    const timeStr =
        `${now.getHours()
            .toString()
            .padStart(2, '0')}:${now.getMinutes()
            .toString()
            .padStart(2, '0')}:${now.getSeconds()
            .toString()
            .padStart(2, '0')}`;

    occupancyHistory.push({

        time: timeStr,

        util: util,

        predicted:
            Math.min(
                100,
                Math.max(
                    0,
                    util +
                    Math.floor(
                        Math.random() * 10 - 2
                    )
                )
            )

    });

    if (
        occupancyHistory.length > 20
    ) {

        occupancyHistory.shift();

    }

    updateMultiChart();

    if (distChartInstance) {

        updateDistributionChart();

    }

    updateZoneTraffic();

}


// ==========================================
// ZONE TRAFFIC
// ==========================================

function updateZoneTraffic() {

    ZONES.forEach(
        zone => {

            const total =
                SLOTS_PER_ZONE;

            const occ =
                parkingState[zone]
                    ? parkingState[zone]
                        .filter(
                            s => s.occupied
                        ).length
                    : 0;

            const pct =
                (
                    occ /
                    total
                ) * 100;

            let level;
            let label;
            let emoji;

            if (pct >= 88) {

                level =
                    'traffic-critical';

                label =
                    'CRITICAL';

                emoji =
                    '🔴';

            }

            else if (pct >= 62) {

                level =
                    'traffic-high';

                label =
                    'High';

                emoji =
                    '🟠';

            }

            else if (pct >= 38) {

                level =
                    'traffic-medium';

                label =
                    'Medium';

                emoji =
                    '🟡';

            }

            else {

                level =
                    'traffic-low';

                label =
                    'Low';

                emoji =
                    '🟢';

            }

            const zoneEl =
                document.getElementById(
                    `zone-${zone}`
                );

            if (zoneEl) {

                zoneEl.className =
                    `zone ${level}`;

            }

            const badge =
                document.getElementById(
                    `traffic-${zone}`
                );

            if (badge) {

                badge.className =
                    `traffic-badge ${level}`;

                badge.innerHTML =
                    `${emoji} ${label} &nbsp;<span style="opacity:.7;font-weight:400">${occ}/${total}</span>`;

            }

            const bar =
                document.getElementById(
                    `tbar-${zone}`
                );

            if (bar) {

                bar.style.width =
                    `${pct}%`;

            }

            const bpZone =
                document.getElementById(
                    `bp-z-${zone}`
                );

            if (bpZone) {

                const posClass =
                    zone === '1'
                        ? 'bp-a'
                        : (
                            zone === '2'
                                ? 'bp-b'
                                : 'bp-c'
                        );

                bpZone.className =
                    `bp-zone ${posClass} ${level}`;

            }

            const bpBar =
                document.getElementById(
                    `bpbar-${zone}`
                );

            if (bpBar) {

                bpBar.style.width =
                    `${pct}%`;

            }

            const bpBadge =
                document.getElementById(
                    `bpbadge-${zone}`
                );

            if (bpBadge) {

                bpBadge.textContent =
                    `${emoji} ${label} ${occ}/${total}`;

            }

        }
    );

}


// ==========================================
// UTILITY
// ==========================================

function getAllSlots() {

    let all = [];

    ZONES.forEach(
        zone => {

            if (parkingState[zone]) {

                all =
                    all.concat(
                        parkingState[zone]
                    );

            }

        }
    );

    return all;

}


// ==========================================
// NUMBER PLATE GENERATOR
// ==========================================

function generatePlate() {

    const letters =
        'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

    const L1 =
        letters[
            Math.floor(
                Math.random() * 26
            )
        ] +
        letters[
            Math.floor(
                Math.random() * 26
            )
        ];

    const N1 =
        Math.floor(
            Math.random() * 90
        ) + 10;

    const L2 =
        letters[
            Math.floor(
                Math.random() * 26
            )
        ] +
        letters[
            Math.floor(
                Math.random() * 26
            )
        ];

    const N2 =
        Math.floor(
            Math.random() * 9000
        ) + 1000;

    return `${L1}-${N1}-${L2}-${N2}`;

}


// ==========================================
// TIME FORMAT
// ==========================================

function formatTime12(date) {

    let hours =
        date.getHours();

    let minutes =
        date.getMinutes();

    const ampm =
        hours >= 12
            ? 'PM'
            : 'AM';

    hours =
        hours % 12;

    hours =
        hours
            ? hours
            : 12;

    minutes =
        minutes < 10
            ? '0' + minutes
            : minutes;

    return `${hours}:${minutes} ${ampm}`;

}


// ==========================================
// PANEL GLOW
// ==========================================

function glowPanel(id) {

    const el =
        document.getElementById(
            id
        );

    if (el) {

        el.classList.add(
            'active-update'
        );

        setTimeout(
            () => {

                el.classList.remove(
                    'active-update'
                );

            },
            1200
        );

    }

}


// ==========================================
// CHART DEFAULTS
// ==========================================

if (
    typeof Chart !== 'undefined'
) {

    Chart.defaults.color =
        '#94A3B8';

    Chart.defaults.font.family =
        "'Poppins', 'Inter', sans-serif";

}


// ==========================================
// MAIN OCCUPANCY CHART
// ==========================================

function initChart() {

    if (
        typeof Chart === 'undefined'
    ) {

        console.warn(
            '[Chart] Chart.js not loaded.'
        );

        return;

    }

    const canvas =
        document.getElementById(
            'occupancyChart'
        );

    if (!canvas) {

        return;

    }

    const ctx =
        canvas.getContext('2d');

    chartInstance =
        new Chart(
            ctx,
            {

                type: 'line',

                data: {

                    labels: [],

                    datasets: [

                        {

                            label:
                                'Actual Occupancy (%)',

                            data: [],

                            borderColor:
                                '#00D2FF',

                            backgroundColor:
                                'rgba(0, 210, 255, 0.15)',

                            borderWidth:
                                3,

                            tension:
                                0.3,

                            fill:
                                true,

                            pointRadius:
                                2

                        },

                        {

                            label:
                                'Predicted Trend (%)',

                            data: [],

                            borderColor:
                                'rgba(0, 102, 255, 0.7)',

                            borderWidth:
                                2,

                            borderDash:
                                [5, 5],

                            tension:
                                0.4,

                            fill:
                                false,

                            pointRadius:
                                0

                        }

                    ]

                },

                options: {

                    responsive:
                        true,

                    maintainAspectRatio:
                        false,

                    plugins: {

                        legend: {

                            position:
                                'top',

                            align:
                                'end'

                        },

                        tooltip: {

                            mode:
                                'index',

                            intersect:
                                false

                        }

                    },

                    scales: {

                        y: {

                            min:
                                0,

                            max:
                                100,

                            grid: {

                                color:
                                    'rgba(255, 255, 255, 0.05)'

                            }

                        },

                        x: {

                            grid: {

                                display:
                                    false

                            }

                        }

                    },

                    animation: {

                        duration:
                            0

                    }

                }

            }
        );

}


// ==========================================
// UPDATE MAIN CHART
// ==========================================

function updateMultiChart() {

    if (!chartInstance) {

        return;

    }

    chartInstance.data.labels =
        occupancyHistory.map(
            h => h.time
        );

    chartInstance.data.datasets[0].data =
        occupancyHistory.map(
            h => h.util
        );

    chartInstance.data.datasets[1].data =
        occupancyHistory.map(
            h => h.predicted
        );

    chartInstance.update();

}


// ==========================================
// SECONDARY CHARTS
// ==========================================

function initSecondaryCharts() {

    if (
        typeof Chart === 'undefined'
    ) {

        return;

    }

    const revCanvas =
        document.getElementById(
            'revenueChart'
        );

    const distCanvas =
        document.getElementById(
            'distributionChart'
        );

    if (
        !revCanvas ||
        !distCanvas
    ) {

        return;

    }


    // ======================================
    // REVENUE
    // ======================================

    const ctxRev =
        revCanvas.getContext('2d');

    revChartInstance =
        new Chart(
            ctxRev,
            {

                type: 'bar',

                data: {

                    labels: [
                        'Mon',
                        'Tue',
                        'Wed',
                        'Thu',
                        'Fri',
                        'Sat',
                        'Sun'
                    ],

                    datasets: [

                        {

                            label:
                                'Revenue (₹)',

                            data: [
                                45000,
                                48000,
                                42500,
                                52000,
                                71000,
                                82000,
                                68000
                            ],

                            backgroundColor:
                                'rgba(0, 210, 255, 0.5)',

                            borderColor:
                                '#00D2FF',

                            borderWidth:
                                1,

                            borderRadius:
                                4

                        }

                    ]

                },

                options: {

                    responsive:
                        true,

                    maintainAspectRatio:
                        false,

                    plugins: {

                        legend: {

                            display:
                                false

                        }

                    },

                    scales: {

                        y: {

                            grid: {

                                color:
                                    'rgba(255,255,255,0.05)'

                            }

                        },

                        x: {

                            grid: {

                                display:
                                    false

                            }

                        }

                    }

                }

            }
        );


    // ======================================
    // DISTRIBUTION
    // ======================================

    const ctxDist =
        distCanvas.getContext('2d');

    distChartInstance =
        new Chart(
            ctxDist,
            {

                type: 'doughnut',

                data: {

                    labels: [
                        'Zone 1 (Premium)',
                        'Zone 2 (Std)',
                        'Zone 3 (Eco)'
                    ],

                    datasets: [

                        {

                            data:
                                [1, 1, 1],

                            backgroundColor: [
                                '#00D2FF',
                                '#0070F3',
                                '#38BDF8'
                            ],

                            borderWidth:
                                0,

                            hoverOffset:
                                4

                        }

                    ]

                },

                options: {

                    responsive:
                        true,

                    maintainAspectRatio:
                        false,

                    cutout:
                        '75%',

                    plugins: {

                        legend: {

                            position:
                                'bottom',

                            labels: {

                                color:
                                    '#e2e8f0'

                            }

                        }

                    }

                }

            }
        );

    updateDistributionChart();

}


// ==========================================
// DISTRIBUTION CHART UPDATE
// ==========================================

function updateDistributionChart() {

    if (!distChartInstance) {

        return;

    }

    const oA =
        parkingState['1']
            ? parkingState['1']
                .filter(
                    s => s.occupied
                ).length
            : 0;

    const oB =
        parkingState['2']
            ? parkingState['2']
                .filter(
                    s => s.occupied
                ).length
            : 0;

    const oC =
        parkingState['3']
            ? parkingState['3']
                .filter(
                    s => s.occupied
                ).length
            : 0;

    if (
        oA + oB + oC === 0
    ) {

        distChartInstance
            .data
            .datasets[0]
            .data =
            [1, 1, 1];

    }

    else {

        distChartInstance
            .data
            .datasets[0]
            .data =
            [oA, oB, oC];

    }

    distChartInstance.update();

}


// ==========================================
// AUTH
// ==========================================

function logout() {

    sessionStorage.removeItem(
        'pc_auth'
    );

    sessionStorage.removeItem(
        'pc_user'
    );

    window.location.href =
        'login.html';

}


// ==========================================
// SHOW LOGGED-IN USER
// ==========================================

(function () {

    const user =
        sessionStorage.getItem(
            'pc_user'
        ) || '';

    const el =
        document.getElementById(
            'banner-user'
        );

    if (
        el &&
        user
    ) {

        el.textContent =
            '👤 ' + user;

    }

})();


// ==========================================
// DOM READY
// ==========================================

window.addEventListener(
    'DOMContentLoaded',
    init
);


// ==========================================
// EXPORT REPORT
// ==========================================

function exportReport() {

    window.open(
        'report.html',
        '_blank'
    );

}