/** 
 * MIO 5TL MAINTENANCE TRACKER
 * Full Core Logic (Waktu, Jarak, Notifikasi & Skeleton)
 */

// 1. Registrasi Service Worker (Syarat PWA)
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js')
            .then(reg => console.log("SW Terdaftar:", reg.scope))
            .catch(err => console.error("SW Gagal:", err));
    });
}

// 2. Database Default (Terdapat batas Bulan / monthInterval)
const defaultSpareparts = [
    { id: 1, name: "Oli Mesin", lastChange: 12000, interval: 3000, monthInterval: 2, desc: "SAE 20W-40 (800ml)", lastDate: "-", lastTimestamp: 0 },
    { id: 2, name: "Oli Gardan", lastChange: 12000, interval: 8000, monthInterval: 4, desc: "Yamalube Gear (100ml)", lastDate: "-", lastTimestamp: 0 },
    { id: 3, name: "Busi", lastChange: 10000, interval: 8000, monthInterval: 8, desc: "NGK CR7HSA", lastDate: "-", lastTimestamp: 0 },
    { id: 4, name: "Servis Karburator", lastChange: 14000, interval: 4000, monthInterval: 3, desc: "Bongkar & Pembersihan", lastDate: "-", lastTimestamp: 0 },
    { id: 5, name: "Saringan Udara", lastChange: 5000, interval: 12000, monthInterval: 12, desc: "Tipe basah (Ganti baru)", lastDate: "-", lastTimestamp: 0 },
    { id: 6, name: "V-Belt CVT", lastChange: 0, interval: 20000, monthInterval: 18, desc: "Cek fisik per 10rb KM", lastDate: "-", lastTimestamp: 0 },
    { id: 7, name: "Roller CVT", lastChange: 0, interval: 12000, monthInterval: 12, desc: "Berat Standar: 11 gram", lastDate: "-", lastTimestamp: 0 },
    { id: 8, name: "Kampas Rem Depan", lastChange: 11000, interval: 10000, monthInterval: 12, desc: "Disc Pad", lastDate: "-", lastTimestamp: 0 },
    { id: 9, name: "Kampas Rem Belakang", lastChange: 8000, interval: 15000, monthInterval: 18, desc: "Tromol", lastDate: "-", lastTimestamp: 0 },
    { id: 10, name: "Minyak Rem", lastChange: 0, interval: 20000, monthInterval: 24, desc: "Kuras (DOT 3 / 4)", lastDate: "-", lastTimestamp: 0 }
];

let currentSavedOdo = parseInt(localStorage.getItem('mio_odo')) || 14500;
const formatKM = new Intl.NumberFormat('id-ID');

// Migrasi cerdas: Jika data lama tidak punya 'lastTimestamp', isi dengan waktu saat ini
let spareparts = JSON.parse(localStorage.getItem('mio_parts')) || defaultSpareparts;
spareparts = spareparts.map(part => {
    let defaultPart = defaultSpareparts.find(p => p.id === part.id);
    if (!part.monthInterval) part.monthInterval = defaultPart.monthInterval;
    if (!part.lastTimestamp) part.lastTimestamp = Date.now(); 
    return part;
});

// 3. Inisialisasi Saat Halaman Dimuat
document.addEventListener("DOMContentLoaded", () => {
    document.getElementById('currentOdo').value = currentSavedOdo;
    updateHeaderOdo(currentSavedOdo);
    
    // Cek status izin notifikasi HP
    if (Notification.permission !== "granted" && Notification.permission !== "denied") {
        document.getElementById('notiBanner').classList.remove('hidden');
    }
    
    // Memulai efek Skeleton & Merender Data
    triggerSkeletonAndRender();
});

function updateHeaderOdo(km) {
    const headerDisplay = document.getElementById('headerOdoDisplay');
    if (headerDisplay) headerDisplay.innerText = `${formatKM.format(km)} KM`;
}

// 4. Sistem Notifikasi (Push / OS)
function requestNotificationPermission() {
    Notification.requestPermission().then(permission => {
        if (permission === "granted") {
            document.getElementById('notiBanner').classList.add('hidden');
            triggerNativeNotification("Notifikasi Aktif!", "Sistem siap memberi peringatan perawatan mesin saat aplikasi dibuka.");
        } else {
            alert("Izin ditolak. Peringatan hanya akan muncul di dalam aplikasi.");
        }
    });
}

function triggerNativeNotification(title, message) {
    if (Notification.permission === "granted" && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready.then(registration => {
            registration.showNotification(title, {
                body: message,
                icon: 'https://cdn-icons-png.flaticon.com/512/725/725301.png',
                vibrate: [200, 100, 200],
                badge: 'https://cdn-icons-png.flaticon.com/512/725/725301.png',
                tag: 'mio-maintenance-alert' // Hindari notif bertumpuk jika dibuka berkali-kali
            });
        });
    }
}

// UI Modal Peringatan (Fallback dalam aplikasi)
function triggerPopupModal(message) {
    document.getElementById('modalMessage').innerText = message;
    document.getElementById('popupModal').classList.remove('hidden');
}
function closeModal() {
    document.getElementById('popupModal').classList.add('hidden');
}

// 5. Animasi Loading Skeleton
function triggerSkeletonAndRender() {
    const grid = document.getElementById('componentsGrid');
    grid.innerHTML = '';
    
    // Cetak 4 blok kerangka (skeleton) agar terkesan modern
    for(let i = 0; i < 4; i++) {
        grid.innerHTML += `
            <div class="bg-slate-900 rounded-2xl border border-slate-800 p-5 h-[230px] flex flex-col justify-between">
                <div>
                    <div class="flex justify-between items-start mb-3">
                        <div class="w-32 h-6 skeleton-box"></div>
                        <div class="w-24 h-5 skeleton-box"></div>
                    </div>
                    <div class="w-full h-1.5 skeleton-box mb-4"></div>
                    <div class="grid grid-cols-2 gap-3 mb-2">
                        <div class="h-14 skeleton-box"></div>
                        <div class="h-14 skeleton-box"></div>
                    </div>
                    <div class="w-full h-3 skeleton-box mt-3 w-3/4"></div>
                </div>
                <div class="w-full h-10 skeleton-box mt-4"></div>
            </div>
        `;
    }

    // Tunggu 800 milidetik, lalu render kalkulasi data sebenarnya
    setTimeout(() => {
        renderCards(currentSavedOdo);
    }, 800);
}

// 6. Logika Utama Kalkulasi Jarak (KM) dan Waktu (Bulan/Hari)
function renderCards(currentOdo) {
    const grid = document.getElementById('componentsGrid');
    grid.innerHTML = '';
    let urgentParts = [];
    const now = Date.now();
    const msInDay = 1000 * 60 * 60 * 24;

    spareparts.forEach(part => {
        // --- KALKULASI JARAK (KM) ---
        const kmUsed = currentOdo - part.lastChange;
        const kmLeft = part.interval - kmUsed;
        const kmPercentage = Math.min((kmUsed / part.interval) * 100, 100);

        // --- KALKULASI WAKTU (HARI/BULAN) ---
        const targetDate = new Date(part.lastTimestamp);
        targetDate.setMonth(targetDate.getMonth() + part.monthInterval);
        const daysLeft = Math.ceil((targetDate.getTime() - now) / msInDay);
        const nextChangeStr = targetDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

        // --- PENENTUAN STATUS ---
        let isUrgent = false;
        let isWarning = false;
        let statusReason = "";

        // JIKA Habis KM ATAU Habis Hari
        if (kmLeft <= 0 || daysLeft <= 0) {
            isUrgent = true;
            statusReason = (kmLeft <= 0) ? "Batas KM Habis!" : "Waktu Expired!";
            urgentParts.push(`${part.name} (${statusReason})`);
        } 
        // JIKA Sisa KM < 500 ATAU Sisa Hari <= 3 Hari
        else if (kmLeft <= 500 || daysLeft <= 3) {
            isWarning = true;
            statusReason = (daysLeft <= 3) ? `H-${daysLeft} Ganti` : "Siap-siap (KM)";
        }

        // Tampilan Visual
        let statusBadge = "bg-emerald-500/20 text-emerald-400 border-emerald-500/30";
        let statusText = "Kondisi Aman";
        let cardBorder = "border-slate-800";
        let progressColor = "bg-emerald-500";

        if (isUrgent) {
            statusBadge = "bg-red-500/20 text-red-400 border-red-500/40 animate-pulse";
            statusText = "WAKTU GANTI";
            cardBorder = "border-red-500/50 shadow-red-500/10 shadow-lg";
            progressColor = "bg-red-500";
        } else if (isWarning) {
            statusBadge = "bg-amber-500/20 text-amber-400 border-amber-500/40";
            statusText = statusReason;
            cardBorder = "border-amber-500/50";
            progressColor = "bg-amber-500";
        }

        const displayedDate = part.lastDate && part.lastDate !== "-" ? part.lastDate : "Belum Reset";

        const card = `
            <div class="bg-slate-900 rounded-2xl border ${cardBorder} p-5 hover:bg-slate-800/80 transition-all duration-300 flex flex-col justify-between fade-in-content">
                <div>
                    <div class="flex justify-between items-start mb-3">
                        <div>
                            <h3 class="text-lg font-bold text-white tracking-wide">${part.name}</h3>
                            <p class="text-xs text-slate-400 mt-0.5">${part.desc}</p>
                        </div>
                        <span class="text-[10px] px-2.5 py-1 rounded-md font-bold uppercase tracking-wider border ${statusBadge}">${statusText}</span>
                    </div>
                    
                    <div class="w-full bg-slate-800 rounded-full h-1.5 mb-4 border border-slate-700/50 overflow-hidden">
                        <div class="${progressColor} h-1.5 rounded-full" style="width: ${kmPercentage}%"></div>
                    </div>

                    <div class="grid grid-cols-2 gap-3 text-sm mb-2">
                        <div class="bg-slate-950/50 p-2.5 rounded-lg border border-slate-800 flex flex-col justify-center">
                            <span class="text-[10px] text-slate-500 uppercase font-semibold mb-1">Sisa Jarak</span>
                            <span class="font-mono text-[13px] font-medium ${kmLeft <= 0 ? 'text-red-400' : 'text-blue-400'}">${kmLeft > 0 ? formatKM.format(kmLeft) + ' KM' : '0 KM'}</span>
                        </div>
                        <div class="bg-slate-950/50 p-2.5 rounded-lg border border-slate-800 flex flex-col justify-center">
                            <span class="text-[10px] text-slate-500 uppercase font-semibold mb-1">Sisa Waktu</span>
                            <span class="font-mono text-[13px] font-medium ${daysLeft <= 3 ? 'text-red-400' : 'text-blue-400'}">${daysLeft > 0 ? daysLeft + ' Hari' : 'Lewat Batas'}</span>
                        </div>
                    </div>
                    
                    <div class="text-[11px] text-slate-500 grid grid-cols-2 mt-3 px-1">
                        <span>Terakhir: <strong class="text-slate-400 font-normal">${displayedDate}</strong></span>
                        <span class="text-right">Batas: <strong class="text-slate-400 font-normal">${nextChangeStr}</strong></span>
                    </div>
                </div>

                <div class="mt-4 pt-3 border-t border-slate-800">
                    <button onclick="resetComponent(${part.id}, ${currentOdo})" class="w-full text-sm bg-slate-800 hover:bg-blue-600 border border-slate-700 hover:border-blue-500 text-slate-300 hover:text-white font-semibold py-2.5 rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
                        Tandai Sudah Diganti
                    </button>
                </div>
            </div>
        `;
        grid.innerHTML += card;
    });

    // Jalankan Push Notification jika ada bagian yang butuh diservis (Memicu saat app dibuka/sinkron)
    if (urgentParts.length > 0) {
        const msgText = `Suku cadang berikut butuh tindakan: ${urgentParts.join(', ')}.`;
        triggerNativeNotification("⚠️ Jadwal Servis Mio Tiba", msgText);
        triggerPopupModal(msgText);
    }
}

// 7. Update Odometer Master
function updateStatus() {
    const odoInput = document.getElementById('currentOdo').value;
    if(!odoInput || odoInput < 0) {
        alert("Input tidak valid. Harap masukkan angka kilometer (KM) yang benar.");
        return;
    }
    currentSavedOdo = parseInt(odoInput);
    localStorage.setItem('mio_odo', currentSavedOdo);
    updateHeaderOdo(currentSavedOdo);
    triggerSkeletonAndRender(); // Mainkan loading saat sinkronisasi
}

// 8. Reset Spesifik per Komponen
function resetComponent(id, currentOdo) {
    if(confirm("Apakah Anda yakin telah mengganti suku cadang ini HARI INI? Jarak dan Waktu akan di-reset dari 0.")) {
        
        const timestampNow = Date.now();
        const dateNow = new Date();
        const formattedDate = dateNow.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });

        spareparts = spareparts.map(part => {
            if(part.id === id) {
                part.lastChange = currentOdo;    // Reset KM Dasar
                part.lastDate = formattedDate;   // Teks Visual Tanggal
                part.lastTimestamp = timestampNow; // Data Waktu Asli Mesin
            }
            return part;
        });
        
        localStorage.setItem('mio_parts', JSON.stringify(spareparts));
        renderCards(currentOdo); // Langsung render agar instan tanpa skeleton
    }
}

// ==========================================
// PWA INSTALLATION PROMPT LOGIC
// ==========================================
let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (!sessionStorage.getItem('install_dismissed')) {
        const installBanner = document.getElementById('installBanner');
        if (installBanner) installBanner.classList.remove('hidden');
    }
});

function installPWA() {
    if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(() => {
            deferredPrompt = null;
            hideInstallBanner();
        });
    }
}

function dismissInstall() {
    sessionStorage.setItem('install_dismissed', 'true');
    hideInstallBanner();
}

function hideInstallBanner() {
    const installBanner = document.getElementById('installBanner');
    if (installBanner) installBanner.classList.add('hidden');
}

window.addEventListener('appinstalled', () => {
    hideInstallBanner();
    requestNotificationPermission();
});
