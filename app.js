const DATA_KEY = 'autocare_data_v1';
const SETTINGS_KEY = 'autocare_settings_v1';
const ACCOUNT_SESSION_KEY = 'autocare_account_session_v1';
const SYNC_ENDPOINT = 'https://script.google.com/macros/s/AKfycbwQkXU4cdVVy_p8XaOGARcJFYiSwC3Z0s1QQhtgAt0ASWtQJhgpFTeZ3xyIoH_3Vw9U/exec';
const PASSWORD_HASH_ITERATIONS = 310000;
const LEGACY_PARTS_KEY = 'mio_parts';
const LEGACY_ODO_KEY = 'mio_odo';
const LEGACY_HISTORY_KEY = 'mio_history';
const formatKM = new Intl.NumberFormat('id-ID');

const legacyMioParts = [
    { id: 1, name: 'Oli Mesin', lastChange: 12000, interval: 3000, monthInterval: 2, desc: 'SAE 20W-40 (800ml)', lastDate: '-', lastTimestamp: 0 },
    { id: 2, name: 'Oli Gardan', lastChange: 12000, interval: 8000, monthInterval: 4, desc: 'Yamalube Gear (100ml)', lastDate: '-', lastTimestamp: 0 },
    { id: 3, name: 'Busi', lastChange: 10000, interval: 8000, monthInterval: 8, desc: 'NGK CR7HSA', lastDate: '-', lastTimestamp: 0 },
    { id: 4, name: 'Servis Karburator', lastChange: 14000, interval: 4000, monthInterval: 3, desc: 'Bongkar & Pembersihan', lastDate: '-', lastTimestamp: 0 },
    { id: 5, name: 'Saringan Udara', lastChange: 5000, interval: 12000, monthInterval: 12, desc: 'Tipe basah (Ganti baru)', lastDate: '-', lastTimestamp: 0 },
    { id: 6, name: 'V-Belt CVT', lastChange: 0, interval: 20000, monthInterval: 18, desc: 'Cek fisik per 10rb KM', lastDate: '-', lastTimestamp: 0 },
    { id: 7, name: 'Roller CVT', lastChange: 0, interval: 12000, monthInterval: 12, desc: 'Berat Standar: 11 gram', lastDate: '-', lastTimestamp: 0 },
    { id: 8, name: 'Kampas Rem Depan', lastChange: 11000, interval: 10000, monthInterval: 12, desc: 'Disc Pad', lastDate: '-', lastTimestamp: 0 },
    { id: 9, name: 'Kampas Rem Belakang', lastChange: 8000, interval: 15000, monthInterval: 18, desc: 'Tromol', lastDate: '-', lastTimestamp: 0 },
    { id: 10, name: 'Minyak Rem', lastChange: 0, interval: 20000, monthInterval: 24, desc: 'Kuras (DOT 3 / 4)', lastDate: '-', lastTimestamp: 0 }
];

const vehicleTypes = {
    'motor-matic': 'Motor Matic',
    'motor-manual': 'Motor Manual',
    mobil: 'Mobil',
    lainnya: 'Lainnya / Mesin'
};

const componentTemplates = {
    'motor-matic': [
        ['Oli mesin', 'Interval sesuai buku panduan atau mekanik'],
        ['Oli gardan', 'Interval sesuai buku panduan atau mekanik'],
        ['Busi', 'Sesuaikan dengan jenis mesin'],
        ['Filter udara', 'Sesuaikan dengan jenis filter'],
        ['Komponen rem', 'Periksa kondisi dan jadwal servis']
    ],
    'motor-manual': [
        ['Oli mesin', 'Interval sesuai buku panduan atau mekanik'],
        ['Busi', 'Sesuaikan dengan jenis mesin'],
        ['Filter udara', 'Sesuaikan dengan jenis filter'],
        ['Rantai dan gir', 'Periksa kondisi dan jadwal servis'],
        ['Komponen rem', 'Periksa kondisi dan jadwal servis']
    ],
    mobil: [
        ['Oli mesin', 'Sesuaikan dengan jenis mesin'],
        ['Filter oli', 'Sesuaikan dengan jenis mesin'],
        ['Filter udara', 'Sesuaikan dengan jenis kendaraan'],
        ['Busi / pemanas', 'Sesuaikan dengan jenis mesin'],
        ['Komponen rem', 'Periksa kondisi dan jadwal servis']
    ],
    lainnya: [
        ['Pelumas', 'Sesuaikan dengan buku panduan mesin'],
        ['Filter', 'Sesuaikan dengan kebutuhan mesin'],
        ['Komponen penggerak', 'Sesuaikan dengan jenis mesin'],
        ['Komponen mesin', 'Tambahkan komponen yang relevan']
    ]
};

let accountSession = loadAccountSession();
let appData = loadAppData(getDataStorageKey(accountSession));
let syncTimer = null;
let syncInProgress = false;
let syncRequested = false;
let accountDialogMode = 'login';
let renderedOdometerText = null;
let tabAnimationFrame = 0;
let deferredPrompt;

function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
    }
    return `ac-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseJSON(raw, fallback) {
    if (raw === null) return fallback;
    try {
        return JSON.parse(raw);
    } catch (error) {
        console.error('Data lokal tidak dapat dibaca sebagai JSON.', error);
        return fallback;
    }
}

function loadAppData(storageKey = DATA_KEY) {
    const stored = parseJSON(localStorage.getItem(storageKey), null);
    if (stored && stored.schemaVersion === 1 && Array.isArray(stored.vehicles)) {
        return {
            schemaVersion: 1,
            selectedVehicleId: stored.selectedVehicleId || null,
            updatedAt: Number(stored.updatedAt) || 0,
            resetAt: Number(stored.resetAt) || 0,
            vehicles: stored.vehicles.map(normalizeVehicle)
        };
    }
    if (storageKey !== DATA_KEY) return createEmptyAppData();
    return migrateLegacyData();
}

function createEmptyAppData() {
    return {
        schemaVersion: 1,
        selectedVehicleId: null,
        updatedAt: 0,
        resetAt: 0,
        vehicles: []
    };
}

function normalizeVehicle(vehicle) {
    return {
        id: String(vehicle.id || makeId()),
        name: String(vehicle.name || 'Kendaraan'),
        type: vehicleTypes[vehicle.type] ? vehicle.type : 'lainnya',
        odometer: Math.max(0, Number(vehicle.odometer) || 0),
        updatedAt: Number(vehicle.updatedAt) || 0,
        odoUpdatedAt: Number(vehicle.odoUpdatedAt) || Number(vehicle.updatedAt) || 0,
        deletedAt: Number(vehicle.deletedAt) || 0,
        odoHistory: Array.isArray(vehicle.odoHistory) ? vehicle.odoHistory : [],
        parts: Array.isArray(vehicle.parts) ? vehicle.parts.map(normalizePart) : [],
        history: Array.isArray(vehicle.history) ? vehicle.history : []
    };
}

function normalizePart(part) {
    return {
        id: String(part.id || makeId()),
        name: String(part.name || 'Komponen'),
        description: String(part.description || part.desc || ''),
        intervalKm: Number.isFinite(Number(part.intervalKm)) && Number(part.intervalKm) > 0
            ? Number(part.intervalKm)
            : Number.isFinite(Number(part.interval)) && Number(part.interval) > 0 ? Number(part.interval) : null,
        intervalMonths: Number.isFinite(Number(part.intervalMonths)) && Number(part.intervalMonths) > 0
            ? Number(part.intervalMonths)
            : Number.isFinite(Number(part.monthInterval)) && Number(part.monthInterval) > 0 ? Number(part.monthInterval) : null,
        lastServiceKm: part.lastServiceKm !== null && part.lastServiceKm !== '' && Number.isFinite(Number(part.lastServiceKm))
            ? Number(part.lastServiceKm)
            : Number.isFinite(Number(part.lastChange)) && (Number(part.lastChange) > 0 || part.lastDate !== '-') ? Number(part.lastChange) : null,
        lastServicedAt: Number(part.lastServicedAt) || (part.lastDate && part.lastDate !== '-' && Number(part.lastTimestamp) ? Number(part.lastTimestamp) : null),
        lastServiceDate: String(part.lastServiceDate || (part.lastDate && part.lastDate !== '-' ? part.lastDate : '')),
        isCustom: Boolean(part.isCustom),
        updatedAt: Number(part.updatedAt) || Number(part.lastTimestamp) || 0,
        deletedAt: Number(part.deletedAt) || 0
    };
}

function migrateLegacyData() {
    const now = Date.now();
    const legacyOdo = Number.parseInt(localStorage.getItem(LEGACY_ODO_KEY), 10);
    const odometer = Number.isSafeInteger(legacyOdo) && legacyOdo >= 0 ? legacyOdo : 0;
    const oldParts = parseJSON(localStorage.getItem(LEGACY_PARTS_KEY), legacyMioParts);
    const legacyParts = (Array.isArray(oldParts) ? oldParts : legacyMioParts).map(part => {
        const normalized = normalizePart(part);
        normalized.id = `legacy-${part.id}`;
        normalized.updatedAt = now;
        return normalized;
    });
    const legacyHistory = parseJSON(localStorage.getItem(LEGACY_HISTORY_KEY), []);
    const vehicleId = 'legacy-mio-5tl';
    const history = (Array.isArray(legacyHistory) ? legacyHistory : []).map(entry => ({
        id: String(entry.id || makeId()),
        vehicleId,
        vehicleName: 'Mio 5TL',
        partName: String(entry.partName || 'Servis'),
        odo: Number(entry.odo) || 0,
        date: String(entry.date || ''),
        timestamp: Number(entry.timestamp) || now,
        updatedAt: Number(entry.timestamp) || now
    }));

    return {
        schemaVersion: 1,
        selectedVehicleId: vehicleId,
        updatedAt: now,
        resetAt: 0,
        vehicles: [{
            id: vehicleId,
            name: 'Mio 5TL',
            type: 'motor-matic',
            odometer,
            updatedAt: now,
            odoUpdatedAt: now,
            deletedAt: 0,
            odoHistory: [{ value: odometer, timestamp: now }],
            parts: legacyParts,
            history
        }]
    };
}

function getDataStorageKey(session = accountSession) {
    return session ? `${DATA_KEY}:${encodeURIComponent(session.username)}` : DATA_KEY;
}

function loadAccountSession() {
    const stored = parseJSON(localStorage.getItem(ACCOUNT_SESSION_KEY), null);
    if (!stored || typeof stored.username !== 'string' || typeof stored.token !== 'string') return null;
    if (!/^[a-z0-9._-]{3,32}$/.test(stored.username) || stored.token.length < 20) return null;
    return {
        username: stored.username,
        token: stored.token,
        expiresAt: Number(stored.expiresAt) || 0
    };
}

function currentVehicle() {
    return appData.vehicles.find(vehicle =>
        vehicle.id === appData.selectedVehicleId && !vehicle.deletedAt
    ) || appData.vehicles.find(vehicle => !vehicle.deletedAt) || null;
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

function formatDate(timestamp) {
    if (!timestamp) return '';
    return new Date(timestamp).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });
}

function setSaveStatus(message, isError = false) {
    const status = document.getElementById('saveStatus');
    const indicator = document.querySelector('.save-indicator');
    if (status) status.textContent = message;
    if (indicator) indicator.classList.toggle('is-error', isError);
}

function persistData(sync = true) {
    appData.updatedAt = Date.now();
    try {
        localStorage.setItem(getDataStorageKey(), JSON.stringify(appData));
        setSaveStatus('Tersimpan');
    } catch (error) {
        console.error('Gagal menyimpan data perawatan ke perangkat.', error);
        setSaveStatus('Gagal menyimpan', true);
        triggerPopupModal('Penyimpanan perangkat gagal. Periksa ruang penyimpanan sebelum melanjutkan.');
        return false;
    }
    if (sync) scheduleSync();
    return true;
}

function updateHeaderOdo(km) {
    const display = document.getElementById('headerOdoDisplay');
    const value = formatKM.format(km);
    if (display) display.textContent = `${value} KM`;

    const counter = document.getElementById('heroOdoDisplay');
    const announcement = document.getElementById('heroOdoAnnounce');
    if (!counter || renderedOdometerText === value) return;

    const previousValue = renderedOdometerText;
    if (previousValue !== null && previousValue.length === value.length) {
        const digitTracks = counter.querySelectorAll('.odo-digit-track');
        let trackIndex = 0;
        Array.from(value).forEach(character => {
            if (!/\d/.test(character)) return;
            const track = digitTracks[trackIndex];
            if (track) track.style.transform = `translateY(-${Number(character)}em)`;
            trackIndex += 1;
        });
    } else {
        counter.replaceChildren();
        Array.from(value).forEach(character => {
            if (/\d/.test(character)) {
                const slot = document.createElement('span');
                const track = document.createElement('span');
                slot.className = 'odo-digit';
                track.className = 'odo-digit-track';
                for (let digit = 0; digit <= 9; digit += 1) {
                    const row = document.createElement('span');
                    row.className = 'odo-digit-row';
                    row.textContent = String(digit);
                    track.append(row);
                }
                track.style.transform = `translateY(-${Number(character)}em)`;
                slot.append(track);
                counter.append(slot);
            } else {
                const separator = document.createElement('span');
                separator.className = 'odo-separator';
                separator.textContent = character;
                counter.append(separator);
            }
        });
        if (previousValue !== null) {
            counter.classList.remove('is-entering');
            requestAnimationFrame(() => counter.classList.add('is-entering'));
        }
    }

    renderedOdometerText = value;
    if (announcement) announcement.textContent = `${value} kilometer`;
}

function bindInteractions() {
    document.getElementById('odometerForm').addEventListener('submit', event => {
        event.preventDefault();
        updateOdometer();
    });

    document.querySelectorAll('[data-odo-increment]').forEach(button => {
        button.addEventListener('click', () => adjustOdometer(Number(button.dataset.odoIncrement)));
    });

    document.querySelectorAll('[data-tab]').forEach(button => {
        button.addEventListener('click', () => activateTab(button.dataset.tab));
    });

    document.querySelector('[data-tab-link="tracker"]').addEventListener('click', event => {
        event.preventDefault();
        activateTab('tracker');
    });

    document.getElementById('vehicleSelect').addEventListener('change', event => {
        appData.selectedVehicleId = event.target.value || null;
        persistData();
        renderApp({ animateCards: true });
    });
    document.getElementById('addVehicleButton').addEventListener('click', () => openVehicleDialog());
    document.getElementById('editVehicleButton').addEventListener('click', () => openVehicleDialog(currentVehicle()?.id));
    document.getElementById('vehicleForm').addEventListener('submit', saveVehicle);
    document.getElementById('deleteVehicleButton').addEventListener('click', deleteCurrentVehicle);
    document.getElementById('addPartButton').addEventListener('click', () => openPartDialog());
    document.getElementById('partForm').addEventListener('submit', savePart);
    document.getElementById('componentsGrid').addEventListener('click', handlePartAction);
    document.querySelectorAll('[data-close-dialog]').forEach(button => {
        button.addEventListener('click', () => closeDialog(button.dataset.closeDialog));
    });
    document.getElementById('syncHelpButton').addEventListener('click', () => document.getElementById('syncHelpDialog').showModal());
    document.getElementById('accountLoginButton').addEventListener('click', () => openAccountDialog('login'));
    document.getElementById('logoutAccountButton').addEventListener('click', logoutAccount);
    document.getElementById('syncNowButton').addEventListener('click', () => syncWithCloud());
    document.getElementById('accountForm').addEventListener('submit', submitAccountForm);
    document.querySelectorAll('[data-account-mode]').forEach(button => {
        button.addEventListener('click', () => setAccountMode(button.dataset.accountMode));
    });
    document.querySelectorAll('[data-password-toggle]').forEach(button => {
        button.addEventListener('click', () => togglePasswordVisibility(button));
    });
    const accountDialog = document.getElementById('accountDialog');
    accountDialog.addEventListener('cancel', event => {
        if (!accountSession) event.preventDefault();
    });
    accountDialog.addEventListener('click', event => {
        if (!accountSession && event.target === accountDialog) event.preventDefault();
    });
    document.getElementById('notificationButton').addEventListener('click', requestNotificationPermission);
    document.getElementById('testNotificationButton').addEventListener('click', testNotification);
    document.getElementById('resetDataButton').addEventListener('click', resetAllData);
}

function activateTab(tabName) {
    const panels = {
        tracker: document.getElementById('trackerPanel'),
        history: document.getElementById('historyPanel'),
        settings: document.getElementById('settingsPanel')
    };
    if (!panels[tabName]) return;
    const activeTab = document.querySelector('.nav-item.is-active');
    if (activeTab && activeTab.dataset.tab === tabName) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
    }

    Object.entries(panels).forEach(([name, panel]) => {
        panel.hidden = name !== tabName;
    });
    document.querySelectorAll('[data-tab]').forEach(button => {
        const isActive = button.dataset.tab === tabName;
        button.classList.toggle('is-active', isActive);
        if (isActive) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
    });
    const activePanel = panels[tabName];
    activePanel.classList.remove('is-entering');
    cancelAnimationFrame(tabAnimationFrame);
    tabAnimationFrame = requestAnimationFrame(() => {
        activePanel.addEventListener('animationend', () => activePanel.classList.remove('is-entering'), { once: true });
        activePanel.classList.add('is-entering');
    });
    if (tabName === 'history') renderHistory();
    if (tabName === 'settings') {
        renderNotificationSettings();
        renderAccountSettings();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderApp({ animateCards = false } = {}) {
    const vehicle = currentVehicle();
    const vehicleSelect = document.getElementById('vehicleSelect');
    const editButton = document.getElementById('editVehicleButton');
    const addPartButton = document.getElementById('addPartButton');
    const odoInput = document.getElementById('currentOdo');
    const context = document.getElementById('vehicleContext');

    const activeVehicles = appData.vehicles.filter(item => !item.deletedAt);
    vehicleSelect.innerHTML = activeVehicles.length
        ? activeVehicles.map(item => `<option value="${escapeHTML(item.id)}">${escapeHTML(item.name)}</option>`).join('')
        : '<option value="">Belum ada kendaraan</option>';
    vehicleSelect.value = vehicle ? vehicle.id : '';
    vehicleSelect.disabled = activeVehicles.length === 0;
    editButton.disabled = !vehicle;
    addPartButton.disabled = !vehicle;

    if (!vehicle) {
        odoInput.value = 0;
        odoInput.disabled = true;
        document.querySelectorAll('[data-odo-increment]').forEach(button => { button.disabled = true; });
        updateHeaderOdo(0);
        context.textContent = 'Tambahkan kendaraan untuk mulai mencatat perawatan.';
        renderCards(null);
    } else {
        odoInput.disabled = false;
        document.querySelectorAll('[data-odo-increment]').forEach(button => { button.disabled = false; });
        odoInput.value = vehicle.odometer;
        updateHeaderOdo(vehicle.odometer);
        context.textContent = `${vehicleTypes[vehicle.type]} · perbarui odometer untuk melihat jadwal berikutnya.`;
        renderCards(vehicle, { animateCards });
    }
    renderHistory();
    renderNotificationSettings();
}

function adjustOdometer(increment) {
    const input = document.getElementById('currentOdo');
    const vehicle = currentVehicle();
    if (!vehicle) return;
    const inputValue = Number.parseInt(input.value, 10);
    const startingValue = Number.isSafeInteger(inputValue) && inputValue >= 0 ? inputValue : vehicle.odometer;
    input.value = startingValue + increment;
    updateOdometer();
}

function updateOdometer() {
    const vehicle = currentVehicle();
    const input = document.getElementById('currentOdo');
    const value = Number(input.value);
    if (!vehicle) return;
    if (!input.value || !Number.isSafeInteger(value) || value < 0) {
        alert('Masukkan odometer berupa bilangan bulat 0 atau lebih.');
        input.focus();
        return;
    }

    const previousUrgent = new Set(getUrgentParts(vehicle).map(part => part.id));
    const now = Date.now();
    vehicle.odometer = value;
    vehicle.odoUpdatedAt = now;
    vehicle.updatedAt = now;
    vehicle.odoHistory = [...vehicle.odoHistory, { value, timestamp: now }].slice(-120);
    persistData();
    renderApp();
    const newlyUrgent = getUrgentParts(vehicle).filter(part => !previousUrgent.has(part.id));
    if (newlyUrgent.length) {
        const message = `${vehicle.name}: ${newlyUrgent.map(part => part.name).join(', ')} perlu diperiksa.`;
        triggerPopupModal(message);
        notifyUser('Jadwal perawatan', message);
    }
}

function openVehicleDialog(vehicleId = null) {
    const form = document.getElementById('vehicleForm');
    const vehicle = vehicleId ? appData.vehicles.find(item => item.id === vehicleId && !item.deletedAt) : null;
    form.reset();
    document.getElementById('vehicleId').value = vehicle ? vehicle.id : '';
    document.getElementById('vehicleName').value = vehicle ? vehicle.name : '';
    document.getElementById('vehicleType').value = vehicle ? vehicle.type : 'motor-matic';
    document.getElementById('vehicleOdo').value = vehicle ? vehicle.odometer : 0;
    document.getElementById('vehicleDialogTitle').textContent = vehicle ? 'Edit kendaraan' : 'Tambah kendaraan';
    document.getElementById('deleteVehicleButton').hidden = !vehicle;
    document.getElementById('vehicleDialog').showModal();
    document.getElementById('vehicleName').focus();
}

function saveVehicle(event) {
    event.preventDefault();
    const id = document.getElementById('vehicleId').value;
    const name = document.getElementById('vehicleName').value.trim();
    const type = document.getElementById('vehicleType').value;
    const odometer = Number(document.getElementById('vehicleOdo').value);
    if (!name || !vehicleTypes[type] || !Number.isSafeInteger(odometer) || odometer < 0) {
        alert('Periksa nama, jenis, dan odometer kendaraan.');
        return;
    }

    const now = Date.now();
    let vehicle = id ? appData.vehicles.find(item => item.id === id && !item.deletedAt) : null;
    if (vehicle) {
        vehicle.name = name;
        vehicle.type = type;
        if (vehicle.odometer !== odometer) {
            vehicle.odometer = odometer;
            vehicle.odoUpdatedAt = now;
            vehicle.odoHistory = [...vehicle.odoHistory, { value: odometer, timestamp: now }].slice(-120);
        }
        vehicle.updatedAt = now;
    } else {
        vehicle = {
            id: makeId(),
            name,
            type,
            odometer,
            updatedAt: now,
            odoUpdatedAt: now,
            deletedAt: 0,
            odoHistory: [{ value: odometer, timestamp: now }],
            parts: componentTemplates[type].map(([partName, description]) => ({
                id: makeId(),
                name: partName,
                description,
                intervalKm: null,
                intervalMonths: null,
                lastServiceKm: null,
                lastServicedAt: null,
                lastServiceDate: '',
                isCustom: false,
                updatedAt: now,
                deletedAt: 0
            })),
            history: []
        };
        appData.vehicles.push(vehicle);
    }
    appData.selectedVehicleId = vehicle.id;
    persistData();
    closeDialog('vehicleDialog');
    renderApp({ animateCards: true });
}

function deleteCurrentVehicle() {
    const vehicle = currentVehicle();
    if (!vehicle || !confirm(`Hapus ${vehicle.name} beserta data perawatannya dari daftar?`)) return;
    const now = Date.now();
    vehicle.deletedAt = now;
    vehicle.updatedAt = now;
    const next = appData.vehicles.find(item => item.id !== vehicle.id && !item.deletedAt);
    appData.selectedVehicleId = next ? next.id : null;
    persistData();
    closeDialog('vehicleDialog');
    renderApp();
}

function openPartDialog(partId = null) {
    const vehicle = currentVehicle();
    if (!vehicle) return;
    const part = partId ? vehicle.parts.find(item => item.id === partId && !item.deletedAt) : null;
    const form = document.getElementById('partForm');
    form.reset();
    document.getElementById('partId').value = part ? part.id : '';
    document.getElementById('partName').value = part ? part.name : '';
    document.getElementById('partDescription').value = part ? part.description : '';
    document.getElementById('partIntervalKm').value = part && part.intervalKm ? part.intervalKm : '';
    document.getElementById('partIntervalMonths').value = part && part.intervalMonths ? part.intervalMonths : '';
    document.getElementById('partLastServiceKm').value = part && part.lastServiceKm !== null ? part.lastServiceKm : '';
    document.getElementById('partLastServiceDate').value = part && part.lastServicedAt
        ? new Date(part.lastServicedAt).toISOString().slice(0, 10)
        : '';
    document.getElementById('partDialogTitle').textContent = part ? 'Edit komponen' : 'Tambah komponen custom';
    document.getElementById('partDialog').showModal();
    document.getElementById('partName').focus();
}

function optionalInteger(inputId, minimum) {
    const raw = document.getElementById(inputId).value.trim();
    if (raw === '') return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value >= minimum ? value : NaN;
}

function savePart(event) {
    event.preventDefault();
    const vehicle = currentVehicle();
    if (!vehicle) return;
    const id = document.getElementById('partId').value;
    const name = document.getElementById('partName').value.trim();
    const description = document.getElementById('partDescription').value.trim();
    const intervalKm = optionalInteger('partIntervalKm', 1);
    const intervalMonths = optionalInteger('partIntervalMonths', 1);
    const lastServiceKm = optionalInteger('partLastServiceKm', 0);
    const dateValue = document.getElementById('partLastServiceDate').value;
    if (!name || [intervalKm, intervalMonths, lastServiceKm].some(Number.isNaN) ||
        (intervalKm === null && intervalMonths === null)) {
        alert('Isi nama komponen dan setidaknya satu interval yang valid.');
        return;
    }

    const now = Date.now();
    const existing = id ? vehicle.parts.find(item => item.id === id && !item.deletedAt) : null;
    let lastServicedAt = null;
    if (dateValue) {
        const parsedDate = new Date(`${dateValue}T12:00:00`).getTime();
        if (!Number.isFinite(parsedDate)) {
            alert('Tanggal servis terakhir tidak valid.');
            return;
        }
        lastServicedAt = parsedDate;
    }

    if (existing) {
        Object.assign(existing, { name, description, intervalKm, intervalMonths, updatedAt: now });
        if (lastServiceKm !== null) existing.lastServiceKm = lastServiceKm;
        else if (document.getElementById('partLastServiceKm').value === '') existing.lastServiceKm = null;
        existing.lastServicedAt = lastServicedAt;
        existing.lastServiceDate = dateValue ? formatDate(lastServicedAt) : '';
    } else {
        vehicle.parts.push({
            id: makeId(),
            name,
            description,
            intervalKm,
            intervalMonths,
            lastServiceKm,
            lastServicedAt,
            lastServiceDate: dateValue ? formatDate(lastServicedAt) : '',
            isCustom: true,
            updatedAt: now,
            deletedAt: 0
        });
    }
    vehicle.updatedAt = now;
    persistData();
    closeDialog('partDialog');
    renderApp();
}

function handlePartAction(event) {
    const button = event.target.closest('[data-part-action]');
    if (!button) return;
    const vehicle = currentVehicle();
    if (!vehicle) return;
    const part = vehicle.parts.find(item => item.id === button.dataset.partId && !item.deletedAt);
    if (!part) return;

    if (button.dataset.partAction === 'service') markPartServiced(vehicle, part);
    if (button.dataset.partAction === 'edit') openPartDialog(part.id);
    if (button.dataset.partAction === 'delete') deletePart(vehicle, part);
    if (button.dataset.partAction === 'calendar') openCalendarEvent(vehicle, part);
}

function markPartServiced(vehicle, part) {
    if (!confirm(`Catat ${part.name} sudah diservis hari ini?`)) return;
    const now = Date.now();
    const date = formatDate(now);
    part.lastServiceKm = vehicle.odometer;
    part.lastServicedAt = now;
    part.lastServiceDate = date;
    part.updatedAt = now;
    vehicle.history.unshift({
        id: makeId(),
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        partName: part.name,
        odo: vehicle.odometer,
        date,
        timestamp: now,
        updatedAt: now
    });
    vehicle.history = vehicle.history.slice(0, 500);
    vehicle.updatedAt = now;
    persistData();
    renderApp();
}

function deletePart(vehicle, part) {
    if (!confirm(`Hapus ${part.name} dari daftar perawatan?`)) return;
    const now = Date.now();
    part.deletedAt = now;
    part.updatedAt = now;
    vehicle.updatedAt = now;
    persistData();
    renderApp();
}

function addMonths(date, months) {
    const result = new Date(date);
    const originalDay = result.getDate();
    result.setDate(1);
    result.setMonth(result.getMonth() + months);
    const finalDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
    result.setDate(Math.min(originalDay, finalDay));
    return result;
}

function estimateDailyUsage(vehicle) {
    const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
    const readings = vehicle.odoHistory
        .filter(reading => reading.timestamp >= cutoff && Number.isFinite(Number(reading.value)))
        .sort((a, b) => a.timestamp - b.timestamp);
    if (readings.length < 2) return null;
    const first = readings[0];
    const last = readings[readings.length - 1];
    const elapsedDays = (last.timestamp - first.timestamp) / (24 * 60 * 60 * 1000);
    const usedKm = Number(last.value) - Number(first.value);
    return elapsedDays >= 1 && usedKm > 0 ? usedKm / elapsedDays : null;
}

function getPartStatus(vehicle, part) {
    const hasValidKmBaseline = part.lastServiceKm !== null && part.lastServiceKm <= vehicle.odometer;
    const kmRemaining = part.intervalKm && hasValidKmBaseline
        ? part.intervalKm - (vehicle.odometer - part.lastServiceKm)
        : null;
    const nextDate = part.intervalMonths && part.lastServicedAt
        ? addMonths(new Date(part.lastServicedAt), part.intervalMonths)
        : null;
    const daysRemaining = nextDate
        ? Math.ceil((nextDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000))
        : null;
    const hasInterval = Boolean(part.intervalKm || part.intervalMonths);
    const hasBaseline = (part.intervalKm && kmRemaining !== null) ||
        (part.intervalMonths && part.lastServicedAt);

    let level = 'safe';
    let statusText = 'Terpantau';
    if (!hasInterval) {
        level = 'unconfigured';
        statusText = 'Atur interval';
    } else if (!hasBaseline) {
        level = 'unconfigured';
        statusText = 'Catat servis terakhir';
    } else if ((kmRemaining !== null && kmRemaining <= 0) || (daysRemaining !== null && daysRemaining <= 0)) {
        level = 'urgent';
        statusText = kmRemaining !== null && kmRemaining <= 0 ? 'Jarak servis tiba' : 'Waktu servis tiba';
    } else if ((kmRemaining !== null && kmRemaining <= 500) || (daysRemaining !== null && daysRemaining <= 7)) {
        level = 'warning';
        statusText = daysRemaining !== null && daysRemaining <= 7
            ? `Dalam ${Math.max(0, daysRemaining)} hari`
            : 'Segera servis';
    }
    return { level, statusText, kmRemaining, daysRemaining, nextDate };
}

function getUrgentParts(vehicle) {
    return vehicle.parts.filter(part => !part.deletedAt && getPartStatus(vehicle, part).level === 'urgent');
}

function getEstimatedServiceDate(vehicle, part, status) {
    const candidates = [];
    if (status.nextDate) candidates.push(status.nextDate);
    if (status.kmRemaining !== null) {
        const dailyUsage = estimateDailyUsage(vehicle);
        if (status.kmRemaining <= 0) {
            candidates.push(new Date());
        } else if (dailyUsage) {
            candidates.push(new Date(Date.now() + (status.kmRemaining / dailyUsage) * 24 * 60 * 60 * 1000));
        }
    }
    if (!candidates.length) return null;
    return new Date(Math.min(...candidates.map(date => date.getTime())));
}

function calendarDateString(date) {
    return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
}

function openCalendarEvent(vehicle, part) {
    const status = getPartStatus(vehicle, part);
    const date = getEstimatedServiceDate(vehicle, part, status);
    if (!date) return;
    const endDate = new Date(date);
    endDate.setDate(endDate.getDate() + 1);
    const title = `Servis ${part.name} · ${vehicle.name}`;
    const details = [
        `Kendaraan: ${vehicle.name} (${vehicleTypes[vehicle.type]})`,
        `Komponen: ${part.name}`,
        `Odometer saat ini: ${formatKM.format(vehicle.odometer)} KM`,
        status.kmRemaining === null ? '' : `Sisa jarak: ${formatKM.format(Math.max(0, status.kmRemaining))} KM`,
        part.description
    ].filter(Boolean).join('\n');
    const url = new URL('https://calendar.google.com/calendar/render');
    url.searchParams.set('action', 'TEMPLATE');
    url.searchParams.set('text', title);
    url.searchParams.set('dates', `${calendarDateString(date)}/${calendarDateString(endDate)}`);
    url.searchParams.set('details', details);
    window.open(url.toString(), '_blank', 'noopener,noreferrer');
}

function renderCards(vehicle, { animateCards = false } = {}) {
    const grid = document.getElementById('componentsGrid');
    const summary = document.getElementById('partsSummary');
    if (!vehicle) {
        grid.innerHTML = '<div class="empty-state"><h2>Belum ada kendaraan</h2><p>Tambahkan kendaraan untuk membuat daftar perawatan.</p></div>';
        summary.textContent = 'Mulai dengan menambahkan kendaraan';
        return;
    }

    const parts = vehicle.parts.filter(part => !part.deletedAt);
    const urgentCount = parts.filter(part => getPartStatus(vehicle, part).level === 'urgent').length;
    const unconfiguredCount = parts.filter(part => getPartStatus(vehicle, part).level === 'unconfigured').length;
    summary.textContent = urgentCount
        ? `${urgentCount} komponen perlu diperiksa`
        : unconfiguredCount
            ? `${parts.length} komponen · ${unconfiguredCount} perlu interval atau catatan servis`
            : `${parts.length} komponen dipantau untuk ${vehicle.name}`;

    if (!parts.length) {
        grid.innerHTML = '<div class="empty-state"><h2>Belum ada komponen</h2><p>Tambahkan komponen yang ingin dipantau untuk kendaraan ini.</p></div>';
        return;
    }

    grid.innerHTML = parts.map((part, index) => {
        const status = getPartStatus(vehicle, part);
        const usedKm = part.lastServiceKm === null || part.lastServiceKm > vehicle.odometer
            ? null
            : Math.max(0, vehicle.odometer - part.lastServiceKm);
        const kmPercent = part.intervalKm && usedKm !== null
            ? Math.min(100, Math.max(0, (usedKm / part.intervalKm) * 100))
            : 0;
        const distanceText = status.kmRemaining === null
            ? part.intervalKm ? 'Catat KM servis terakhir' : 'Interval belum diatur'
            : status.kmRemaining > 0 ? `${formatKM.format(status.kmRemaining)} KM` : '0 KM · terlewati';
        const timeText = status.daysRemaining === null
            ? part.intervalMonths ? 'Catat tanggal servis' : 'Interval waktu belum diatur'
            : status.daysRemaining > 0 ? `${status.daysRemaining} hari lagi` : 'Waktu servis tiba';
        const lastService = part.lastServiceDate || (part.lastServicedAt ? formatDate(part.lastServicedAt) : 'Belum dicatat');
        const targetDate = getEstimatedServiceDate(vehicle, part, status);
        const progressValue = Math.round(kmPercent);
        const safeName = escapeHTML(part.name);
        const safeDescription = escapeHTML(part.description || 'Interval belum diatur');
        const serviceDateText = targetDate ? formatDate(targetDate.getTime()) : 'Belum dapat diperkirakan';
        const calendarLabel = targetDate ? `Ingatkan ${safeName} di Kalender` : `Tanggal ${safeName} belum dapat diperkirakan`;
        const progressMarkup = status.kmRemaining === null
            ? '<div class="progress-track progress-track-placeholder" aria-hidden="true"></div>'
            : `<div class="progress-track" role="progressbar" aria-label="Pemakaian interval ${safeName}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progressValue}" aria-valuetext="${progressValue} persen interval terpakai"><div class="progress-fill" style="--progress-scale: ${progressValue / 100}"></div></div>`;

        return `
            <article class="part-card status-${status.level}${animateCards ? ' is-entering' : ''}" style="--card-index: ${index}">
                <div class="part-topline">
                    <div class="part-identity">
                        <span class="part-icon" aria-hidden="true">
                            <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5c-2.2 3.1-5.3 6.4-5.3 10a5.3 5.3 0 0 0 10.6 0c0-3.6-3.1-6.9-5.3-10Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
                        </span>
                        <div>
                            <h3 class="part-name">${safeName}</h3>
                            <p class="part-description">${safeDescription}</p>
                        </div>
                    </div>
                    <span class="status-pill">${status.statusText}</span>
                </div>
                <div class="part-distance">
                    <span>Sisa jarak</span>
                    <strong>${distanceText}</strong>
                </div>
                ${progressMarkup}
                <div class="part-meta">
                    <span>Servis terakhir <strong>${escapeHTML(lastService)}</strong></span>
                    <span>Perkiraan <strong>${escapeHTML(serviceDateText)}</strong></span>
                </div>
                <div class="part-footer">
                    <div class="part-time">Sisa waktu<strong>${escapeHTML(timeText)}</strong></div>
                    <button class="button replace-button" type="button" data-part-action="service" data-part-id="${escapeHTML(part.id)}">Tandai diservis</button>
                </div>
                <div class="part-actions">
                    <button class="text-button" type="button" data-part-action="edit" data-part-id="${escapeHTML(part.id)}">Edit</button>
                    <button class="text-button text-button-danger" type="button" data-part-action="delete" data-part-id="${escapeHTML(part.id)}">Hapus</button>
                    <button class="calendar-button" type="button" data-part-action="calendar" data-part-id="${escapeHTML(part.id)}" aria-label="${calendarLabel}" ${targetDate ? '' : 'disabled'}>
                        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13H4V6a1 1 0 0 1 1-1Zm4 8h2m2 0h2m-6 3h2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
                        Ingatkan di Kalender
                    </button>
                </div>
            </article>
        `;
    }).join('');
}

function renderHistory() {
    const historyList = document.getElementById('historyList');
    const entries = appData.vehicles.flatMap(vehicle => vehicle.history || [])
        .filter(entry => !entry.deletedAt)
        .sort((a, b) => Number(b.timestamp) - Number(a.timestamp));
    if (!entries.length) {
        historyList.innerHTML = `
            <div class="empty-state">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.5M4 4v4.5h4.5M12 7v5l3 2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                <h2>Belum ada riwayat servis</h2>
                <p>Gunakan “Tandai diservis” pada komponen setelah perawatan selesai.</p>
            </div>`;
        return;
    }
    historyList.innerHTML = entries.map(entry => `
        <article class="history-entry">
            <span class="history-marker" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none"><path d="M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13H4V6a1 1 0 0 1 1-1Zm4 8h2m2 0h2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </span>
            <div class="history-info">
                <strong>${escapeHTML(entry.partName)}</strong>
                <span>${escapeHTML(entry.vehicleName || 'Kendaraan')} · ${formatKM.format(Number(entry.odo) || 0)} KM</span>
            </div>
            <time class="history-date" datetime="${new Date(Number(entry.timestamp) || Date.now()).toISOString()}">${escapeHTML(entry.date || formatDate(entry.timestamp))}</time>
        </article>`).join('');
}

function closeDialog(dialogId) {
    if (dialogId === 'accountDialog' && !accountSession) return;
    const dialog = document.getElementById(dialogId);
    if (dialog && dialog.open) dialog.close();
}

function triggerPopupModal(message) {
    const modal = document.getElementById('popupModal');
    document.getElementById('modalMessage').textContent = message;
    if (!modal.open) modal.showModal();
}

function closeModal() {
    closeDialog('popupModal');
}

async function notifyUser(title, message) {
    if (window.FreeApp && typeof window.FreeApp.showNotification === 'function') {
        try {
            await window.FreeApp.showNotification(title, message);
            return true;
        } catch (error) {
            console.error('Bridge notifikasi Android gagal; mencoba notifikasi web.', error);
        }
    }

    if (!('Notification' in window) || Notification.permission !== 'granted') return false;
    try {
        const options = { body: message, icon: './icon.svg', badge: './icon.svg', tag: 'autocare-maintenance-alert' };
        const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
        if (registration) await registration.showNotification(title, options);
        else new Notification(title, options);
        return true;
    } catch (error) {
        console.error('Notifikasi web gagal ditampilkan.', error);
        return false;
    }
}

async function requestNotificationPermission() {
    if (window.FreeApp && typeof window.FreeApp.showNotification === 'function') {
        renderNotificationSettings();
        return;
    }
    if (!('Notification' in window)) {
        alert('Notifikasi tidak tersedia di perangkat ini.');
        renderNotificationSettings();
        return;
    }
    if (Notification.permission === 'denied') {
        alert('Izin notifikasi diblokir. Ubah izin aplikasi melalui pengaturan perangkat.');
        return;
    }
    try {
        const permission = await Notification.requestPermission();
        renderNotificationSettings();
        if (permission === 'granted') await notifyUser('Notifikasi aktif', 'AutoCare Tracker siap mengirim pengingat saat aplikasi digunakan.');
    } catch (error) {
        console.error('Permintaan izin notifikasi gagal.', error);
        alert('Izin notifikasi gagal diminta. Periksa pengaturan browser atau perangkat.');
    }
}

async function testNotification() {
    if (!window.FreeApp || typeof window.FreeApp.showNotification !== 'function') {
        if (!('Notification' in window)) {
            alert('Notifikasi tidak tersedia di perangkat ini.');
            return;
        }
        if (Notification.permission !== 'granted') {
            await requestNotificationPermission();
            return;
        }
    }
    const delivered = await notifyUser('Tes AutoCare Tracker', 'Notifikasi perawatan berhasil diuji.');
    if (!delivered) alert('Notifikasi tidak berhasil dikirim. Periksa izin atau konfigurasi Android bridge.');
}

function renderNotificationSettings() {
    const status = document.getElementById('notificationStatus');
    const button = document.getElementById('notificationButton');
    const nativeBridge = window.FreeApp && typeof window.FreeApp.showNotification === 'function';
    if (nativeBridge) {
        status.textContent = 'Android WebView Bridge tersedia untuk notifikasi native.';
        button.textContent = 'Bridge aktif';
        button.disabled = true;
    } else if (!('Notification' in window)) {
        status.textContent = 'Notifikasi Web tidak tersedia. Tes akan menggunakan Android Bridge jika ada.';
        button.textContent = 'Tidak tersedia';
        button.disabled = true;
    } else {
        button.disabled = false;
        if (Notification.permission === 'granted') {
            status.textContent = 'Izin notifikasi browser aktif di perangkat ini.';
            button.textContent = 'Aktif';
        } else if (Notification.permission === 'denied') {
            status.textContent = 'Izin diblokir. Ubah melalui pengaturan perangkat.';
            button.textContent = 'Diblokir';
            button.disabled = true;
        } else {
            status.textContent = 'Aktifkan izin browser atau sediakan window.FreeApp.showNotification(title, message) di APK.';
            button.textContent = 'Aktifkan';
        }
    }
}

function resetAllData() {
    if (!confirm('Reset odometer semua kendaraan ke 0 KM dan hapus seluruh riwayat servis? Interval serta daftar kendaraan tetap dipertahankan.')) return;
    const now = Date.now();
    appData.resetAt = now;
    appData.vehicles.forEach(vehicle => {
        if (vehicle.deletedAt) return;
        vehicle.odometer = 0;
        vehicle.odoUpdatedAt = now;
        vehicle.updatedAt = now;
        vehicle.odoHistory = [{ value: 0, timestamp: now }];
        vehicle.history = [];
        vehicle.parts.forEach(part => {
            if (part.deletedAt) return;
            part.lastServiceKm = null;
            part.lastServicedAt = null;
            part.lastServiceDate = '';
            part.updatedAt = now;
        });
    });
    persistData();
    renderApp();
    alert('Data perawatan direset. Odometer kembali ke 0 KM.');
}

function scheduleSync() {
    if (!accountSession) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncWithCloud(), 800);
}

function requestWithTimeout(url, options) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    return fetch(url, { ...options, signal: controller.signal, cache: 'no-store' })
        .finally(() => clearTimeout(timeout));
}

function bytesToHex(bytes) {
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
    if (!/^(?:[a-f0-9]{2})+$/i.test(hex)) throw new Error('Data keamanan akun tidak valid.');
    return new Uint8Array(hex.match(/.{2}/g).map(byte => Number.parseInt(byte, 16)));
}

function createRandomHex(byteLength) {
    if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') {
        throw new Error('Perangkat ini tidak menyediakan generator acak yang aman.');
    }
    const bytes = new Uint8Array(byteLength);
    window.crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
}

async function derivePasswordVerifier(password, salt) {
    if (!window.crypto || !window.crypto.subtle || typeof TextEncoder === 'undefined') {
        throw new Error('Hash kata sandi aman tidak tersedia. Buka aplikasi melalui koneksi HTTPS atau WebView yang mendukung Web Crypto.');
    }
    const keyMaterial = await window.crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(password),
        'PBKDF2',
        false,
        ['deriveBits']
    );
    const verifier = await window.crypto.subtle.deriveBits({
        name: 'PBKDF2',
        salt: hexToBytes(salt),
        iterations: PASSWORD_HASH_ITERATIONS,
        hash: 'SHA-256'
    }, keyMaterial, 256);
    return bytesToHex(new Uint8Array(verifier));
}

function normalizeUsername(value) {
    const username = String(value || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
        throw new Error('Username harus 3–32 karakter: huruf, angka, titik, garis bawah, atau tanda hubung.');
    }
    return username;
}

async function accountApi(payload) {
    const response = await requestWithTimeout(SYNC_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error(`Server akun mengembalikan HTTP ${response.status}.`);
    const result = await response.json();
    if (!result || result.ok !== true) {
        throw new Error(result && result.error ? result.error : 'Server akun mengembalikan respons yang tidak valid.');
    }
    return result;
}

function setAccountMode(mode) {
    if (!['login', 'register'].includes(mode)) return;
    accountDialogMode = mode;
    const isRegister = mode === 'register';
    const title = document.getElementById('accountDialogTitle');
    const hint = document.getElementById('accountDialogHint');
    const submit = document.getElementById('accountSubmitButton');
    const password = document.getElementById('accountPassword');
    const confirmField = document.getElementById('accountConfirmField');
    const confirm = document.getElementById('accountPasswordConfirm');

    title.textContent = isRegister ? 'Buat akun AutoCare' : 'Masuk ke akun';
    hint.textContent = isRegister
        ? 'Pilih username unik dan kata sandi minimal 6 karakter.'
        : 'Masuk untuk mengambil data akun dan melanjutkan sinkronisasi.';
    submit.textContent = isRegister ? 'Daftar' : 'Masuk';
    password.autocomplete = isRegister ? 'new-password' : 'current-password';
    confirmField.hidden = !isRegister;
    confirm.required = isRegister;
    resetPasswordVisibility();
    document.getElementById('accountFormStatus').textContent = '';
    document.getElementById('accountFormStatus').classList.remove('is-error');
    document.querySelectorAll('[data-account-mode]').forEach(button => {
        const selected = button.dataset.accountMode === mode;
        button.classList.toggle('is-active', selected);
        button.setAttribute('aria-pressed', String(selected));
    });
}

function resetPasswordVisibility() {
    document.querySelectorAll('[data-password-toggle]').forEach(button => {
        const input = document.getElementById(button.dataset.passwordToggle);
        if (!input) return;
        input.type = 'password';
        button.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-label', input.id === 'accountPassword'
            ? 'Lihat kata sandi'
            : 'Lihat konfirmasi kata sandi');
        button.querySelector('[data-password-icon="show"]').hidden = false;
        button.querySelector('[data-password-icon="hide"]').hidden = true;
    });
}

function togglePasswordVisibility(button) {
    const input = document.getElementById(button.dataset.passwordToggle);
    if (!input) return;
    const isVisible = input.type === 'password';
    input.type = isVisible ? 'text' : 'password';
    button.setAttribute('aria-pressed', String(isVisible));
    button.setAttribute('aria-label', isVisible
        ? (input.id === 'accountPassword' ? 'Sembunyikan kata sandi' : 'Sembunyikan konfirmasi kata sandi')
        : (input.id === 'accountPassword' ? 'Lihat kata sandi' : 'Lihat konfirmasi kata sandi'));
    button.querySelector('[data-password-icon="show"]').hidden = isVisible;
    button.querySelector('[data-password-icon="hide"]').hidden = !isVisible;
}

function openAccountDialog(mode) {
    const form = document.getElementById('accountForm');
    form.reset();
    setAccountMode(mode);
    document.getElementById('accountCancelButton').hidden = !accountSession;
    document.getElementById('accountDialog').showModal();
    document.getElementById('accountUsername').focus();
}

function renderAccountSettings() {
    const loggedIn = Boolean(accountSession);
    document.getElementById('accountName').textContent = loggedIn ? accountSession.username : 'Belum masuk';
    document.getElementById('accountSessionHint').textContent = loggedIn
        ? 'Sesi akun tersimpan di perangkat ini.'
        : 'Data hanya tersimpan di perangkat ini.';
    document.getElementById('accountLoginButton').hidden = loggedIn;
    document.getElementById('logoutAccountButton').hidden = !loggedIn;
    document.getElementById('syncNowButton').hidden = !loggedIn;
    if (!loggedIn) {
        document.getElementById('syncStatus').textContent = 'Masuk untuk mengaktifkan sinkronisasi akun.';
    } else if (!navigator.onLine) {
        document.getElementById('syncStatus').textContent = 'Offline. Perubahan tersimpan di perangkat dan menunggu koneksi.';
    } else {
        document.getElementById('syncStatus').textContent = 'Akun siap. Data disinkronkan otomatis.';
    }
}

async function submitAccountForm(event) {
    event.preventDefault();
    const status = document.getElementById('accountFormStatus');
    const submit = document.getElementById('accountSubmitButton');
    const usernameInput = document.getElementById('accountUsername');
    const passwordInput = document.getElementById('accountPassword');
    const confirmInput = document.getElementById('accountPasswordConfirm');
    const password = passwordInput.value;
    const isRegister = accountDialogMode === 'register';
    submit.disabled = true;
    status.textContent = 'Memeriksa data akun…';
    status.classList.remove('is-error');
    try {
        const username = normalizeUsername(usernameInput.value);
        if (password.length < 6 || password.length > 128) {
            throw new Error('Kata sandi harus 6–128 karakter.');
        }
        if (isRegister && password !== confirmInput.value) {
            throw new Error('Kata sandi dan konfirmasi tidak sama.');
        }
        status.textContent = isRegister ? 'Membuat akun…' : 'Memeriksa akun…';
        let result;
        if (isRegister) {
            const salt = createRandomHex(16);
            const passwordHash = await derivePasswordVerifier(password, salt);
            result = await accountApi({ action: 'register', username, salt, passwordHash });
        } else {
            const challenge = await accountApi({ action: 'challenge', username });
            if (!challenge.exists || !challenge.salt) throw new Error('Username atau kata sandi tidak cocok.');
            const passwordHash = await derivePasswordVerifier(password, challenge.salt);
            result = await accountApi({ action: 'login', username, passwordHash });
        }
        await establishAccountSession(username, result.token, result.expiresAt, isRegister);
    } catch (error) {
        console.error('Proses akun gagal.', error);
        status.textContent = error.message || 'Proses akun gagal. Periksa koneksi lalu coba lagi.';
        status.classList.add('is-error');
    } finally {
        passwordInput.value = '';
        confirmInput.value = '';
        resetPasswordVisibility();
        submit.disabled = false;
    }
}

async function establishAccountSession(username, token, expiresAt, isNewAccount) {
    if (typeof token !== 'string' || token.length < 20) throw new Error('Server tidak mengembalikan sesi akun yang valid.');
    const nextSession = { username, token, expiresAt: Number(expiresAt) || 0 };
    const accountDataKey = getDataStorageKey(nextSession);
    const hasAccountData = localStorage.getItem(accountDataKey) !== null;
    const previousSession = accountSession;
    const previousData = appData;
    const previousSavedSession = localStorage.getItem(ACCOUNT_SESSION_KEY);

    accountSession = nextSession;
    try {
        localStorage.setItem(ACCOUNT_SESSION_KEY, JSON.stringify(nextSession));
        if (hasAccountData) {
            appData = loadAppData(accountDataKey);
        } else if (!isNewAccount) {
            appData = createEmptyAppData();
        }
        if (!persistData(false)) throw new Error('Data akun gagal disimpan di perangkat.');
    } catch (error) {
        accountSession = previousSession;
        appData = previousData;
        try {
            if (previousSavedSession === null) localStorage.removeItem(ACCOUNT_SESSION_KEY);
            else localStorage.setItem(ACCOUNT_SESSION_KEY, previousSavedSession);
        } catch (restoreError) {
            console.error('Sesi sebelumnya gagal dipulihkan setelah penyimpanan akun gagal.', restoreError);
        }
        throw error;
    }

    renderApp();
    renderAccountSettings();
    closeDialog('accountDialog');
    syncWithCloud();
}

function logoutAccount() {
    if (!accountSession) return;
    const session = accountSession;
    try {
        localStorage.removeItem(ACCOUNT_SESSION_KEY);
    } catch (error) {
        console.error('Sesi akun gagal dihapus dari perangkat.', error);
        document.getElementById('syncStatus').textContent = 'Sesi gagal dihapus dari perangkat. Periksa penyimpanan lalu coba lagi.';
        return;
    }
    clearTimeout(syncTimer);
    accountSession = null;
    if (navigator.onLine) {
        accountApi({ action: 'logout', username: session.username, token: session.token })
            .catch(error => console.error('Sesi cloud tidak dapat dicabut saat keluar akun.', error));
    }
    appData = loadAppData(DATA_KEY);
    renderApp();
    renderAccountSettings();
    openAccountDialog('login');
}

function isValidSyncData(data) {
    return Boolean(
        data &&
        data.schemaVersion === 1 &&
        Array.isArray(data.vehicles) &&
        data.vehicles.every(vehicle =>
            vehicle &&
            typeof vehicle.id === 'string' &&
            typeof vehicle.name === 'string' &&
            Boolean(vehicleTypes[vehicle.type]) &&
            Number.isSafeInteger(Number(vehicle.odometer)) &&
            Number(vehicle.odometer) >= 0 &&
            Array.isArray(vehicle.parts) &&
            Array.isArray(vehicle.history)
        )
    );
}

async function syncWithCloud() {
    if (!accountSession) return;
    const status = document.getElementById('syncStatus');
    if (!navigator.onLine) {
        if (status) status.textContent = 'Offline. Perubahan tersimpan di perangkat dan menunggu koneksi.';
        return;
    }
    if (syncInProgress) {
        syncRequested = true;
        return;
    }
    const session = accountSession;
    syncInProgress = true;
    const button = document.getElementById('syncNowButton');
    if (status) status.textContent = 'Menghubungkan ke Google Sheets…';
    if (button) button.disabled = true;
    try {
        const remote = await accountApi({
            action: 'read',
            username: session.username,
            token: session.token
        });
        if (accountSession !== session) return;
        if (remote.exists && !isValidSyncData(remote.data)) {
            throw new Error('Data pada Google Sheets tidak memiliki format AutoCare Tracker yang dikenali.');
        }

        if (remote.exists) {
            appData = mergeAppData(appData, remote.data);
            persistData(false);
        }
        if (accountSession !== session) return;
        await accountApi({
            action: 'write',
            username: session.username,
            token: session.token,
            data: appData
        });
        if (accountSession !== session) return;
        renderApp({ animateCards: true });
        if (status) status.textContent = 'Tersinkronkan dengan Google Sheets.';
    } catch (error) {
        console.error('Sinkronisasi Google Sheets gagal.', error);
        if (status) status.textContent = error.name === 'AbortError'
            ? 'Sinkronisasi melewati batas waktu. Data lokal tetap aman.'
            : `Sinkronisasi gagal: ${error.message || 'Periksa koneksi internet.'}`;
    } finally {
        syncInProgress = false;
        if (button) button.disabled = false;
        if (syncRequested) {
            syncRequested = false;
            scheduleSync();
        }
    }
}

function mergeById(localItems, remoteItems) {
    const items = new Map();
    [...(Array.isArray(remoteItems) ? remoteItems : []), ...(Array.isArray(localItems) ? localItems : [])]
        .forEach(item => {
            if (!item || !item.id) return;
            const existing = items.get(String(item.id));
            const itemTime = Number(item.updatedAt) || Number(item.timestamp) || 0;
            const existingTime = existing ? Number(existing.updatedAt) || Number(existing.timestamp) || 0 : -1;
            const latest = !existing || itemTime >= existingTime ? item : existing;
            const deletedAt = Math.max(Number(item.deletedAt) || 0, Number(existing && existing.deletedAt) || 0);
            items.set(String(item.id), {
                ...latest,
                ...(deletedAt ? { deletedAt, updatedAt: Math.max(Number(latest.updatedAt) || 0, deletedAt) } : {})
            });
        });
    return Array.from(items.values());
}

function mergeAppData(localData, remoteData) {
    const cutoff = Math.max(Number(localData.resetAt) || 0, Number(remoteData.resetAt) || 0);
    const mergedVehicles = mergeById(localData.vehicles, remoteData.vehicles)
        .filter(vehicle => (Number(vehicle.updatedAt) || 0) >= cutoff)
        .map(vehicle => {
            const localVehicle = localData.vehicles.find(item => item.id === vehicle.id);
            const remoteVehicle = remoteData.vehicles.find(item => item.id === vehicle.id);
            const localParts = localVehicle ? localVehicle.parts : [];
            const remoteParts = remoteVehicle ? remoteVehicle.parts : [];
            const localHistory = localVehicle ? localVehicle.history : [];
            const remoteHistory = remoteVehicle ? remoteVehicle.history : [];
            const localReadings = localVehicle ? localVehicle.odoHistory : [];
            const remoteReadings = remoteVehicle ? remoteVehicle.odoHistory : [];
            const newerVehicle = Number(localVehicle && localVehicle.updatedAt) >= Number(remoteVehicle && remoteVehicle.updatedAt)
                ? localVehicle || vehicle
                : remoteVehicle || vehicle;
            const newerOdo = Number(localVehicle && localVehicle.odoUpdatedAt) >= Number(remoteVehicle && remoteVehicle.odoUpdatedAt)
                ? localVehicle || vehicle
                : remoteVehicle || vehicle;
            return {
                ...vehicle,
                name: newerVehicle.name,
                type: newerVehicle.type,
                odometer: newerOdo.odometer,
                updatedAt: Math.max(Number(localVehicle && localVehicle.updatedAt) || 0, Number(remoteVehicle && remoteVehicle.updatedAt) || 0),
                odoUpdatedAt: Math.max(Number(localVehicle && localVehicle.odoUpdatedAt) || 0, Number(remoteVehicle && remoteVehicle.odoUpdatedAt) || 0),
                parts: mergeById(localParts, remoteParts)
                    .filter(part => (Number(part.updatedAt) || 0) >= cutoff)
                    .map(normalizePart),
                history: mergeById(localHistory, remoteHistory)
                    .filter(entry => (Number(entry.updatedAt) || Number(entry.timestamp) || 0) >= cutoff),
                odoHistory: mergeById(
                    localReadings.map(item => ({ ...item, id: `${item.timestamp}-${item.value}` })),
                    remoteReadings.map(item => ({ ...item, id: `${item.timestamp}-${item.value}` }))
                ).map(({ id, ...reading }) => reading).sort((a, b) => a.timestamp - b.timestamp).slice(-120)
            };
        });
    const activeVehicleIds = new Set(mergedVehicles.filter(vehicle => !vehicle.deletedAt).map(vehicle => vehicle.id));
    const preferredId = activeVehicleIds.has(localData.selectedVehicleId)
        ? localData.selectedVehicleId
        : activeVehicleIds.has(remoteData.selectedVehicleId) ? remoteData.selectedVehicleId : null;
    return {
        schemaVersion: 1,
        selectedVehicleId: preferredId || (mergedVehicles.find(vehicle => !vehicle.deletedAt) || {}).id || null,
        updatedAt: Date.now(),
        resetAt: cutoff,
        vehicles: mergedVehicles
    };
}

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js')
            .then(registration => console.info('Service worker aktif:', registration.scope))
            .catch(error => console.error('Service worker gagal didaftarkan.', error));
    });
}

document.addEventListener('DOMContentLoaded', () => {
    try {
        localStorage.removeItem(SETTINGS_KEY);
    } catch (error) {
        console.error('Pengaturan sinkronisasi lama gagal dihapus dari perangkat.', error);
    }
    bindInteractions();
    renderAccountSettings();
    renderApp({ animateCards: true });
    if (!localStorage.getItem(DATA_KEY)) persistData(false);
    if (accountSession) syncWithCloud();
    else openAccountDialog('login');
});

window.addEventListener('online', () => {
    renderAccountSettings();
    if (accountSession) syncWithCloud();
});

window.addEventListener('offline', renderAccountSettings);

window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    if (!sessionStorage.getItem('install_dismissed')) {
        document.getElementById('installBanner').hidden = false;
    }
});

function installPWA() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(() => {
        deferredPrompt = null;
        hideInstallBanner();
    }).catch(error => console.error('Prompt instalasi gagal.', error));
}

function dismissInstall() {
    sessionStorage.setItem('install_dismissed', 'true');
    hideInstallBanner();
}

function hideInstallBanner() {
    const installBanner = document.getElementById('installBanner');
    if (installBanner) installBanner.hidden = true;
}

window.addEventListener('appinstalled', () => {
    hideInstallBanner();
    requestNotificationPermission();
});
