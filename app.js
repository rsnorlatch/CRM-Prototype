import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { normalizeWaPhone, isValidWaPhone, maskPhone, WA_PHONE_ERROR } from './src/assets/js/phone.js';
import { clearNavigationRole, getCachedNavigationRole, rememberNavigationRole } from './src/assets/js/navigation-role.js';

const clientConfigured = !SUPABASE_URL.includes('YOUR_PROJECT_ID')
    && !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_PUBLISHABLE_KEY');
const supabase = clientConfigured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const views = ['home', 'preorder', 'orders', 'broadcast'];
const state = { user: null, profile: null, navigationRoleHint: null, authReady: false, menu: [], cart: new Map(), toastTimer: null };
let profileRequest = null;
let profileRequestUserId = null;
let profileRequestId = 0;
let authEventRevision = 0;
let resolveAuthInitialization;
const authInitialization = new Promise(resolve => { resolveAuthInitialization = resolve; });
const currency = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const statusNames = {
    pending: 'menunggu konfirmasi',
    confirmed: 'dikonfirmasi',
    preparing: 'sedang disiapkan',
    ready: 'siap diambil',
    completed: 'selesai',
    cancelled: 'dibatalkan',
};
const broadcastTemplates = [
    { key: 'promo_weekend', name: 'Promo akhir minggu', text: 'Halo {{nama}}, jangan lewatkan promo akhir minggu di SUNA. Ayo cek menu terbaru dan pesan lebih awal!' },
    { key: 'custom', name: 'Pesan khusus', text: '' },
];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function message(target, text, isError = false) {
    const element = typeof target === 'string' ? $(target) : target;
    element.textContent = text;
    element.classList.toggle('error', isError);
}

function showToast(text, isError = false) {
    const toast = $('#toast');
    toast.textContent = text;
    toast.classList.toggle('error', isError);
    toast.classList.add('show');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove('show'), 4200);
}

function setView(view) {
    if (!views.includes(view)) return;
    if (view === 'orders' && !state.user) view = 'home';
    if (view === 'broadcast' && state.profile?.role !== 'admin') view = 'home';
    if (view === 'preorder' && (state.profile?.role === 'admin' || state.navigationRoleHint === 'admin')) view = 'home';
    for (const name of views) $(`#${name}-view`).hidden = name !== view;
    $$('.nav-link[data-view]').forEach(button => {
        const active = button.dataset.view === view;
        button.classList.toggle('active', active);
        if (active) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
    });
    updateRoleNavigation();
    if (view === 'preorder') loadMenu();
    if (view === 'orders') loadOrders();
    if (view === 'broadcast') {
        loadCampaigns();
        renderTemplateSelect();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setAuthMode(mode) {
    const signup = mode === 'signup';
    $('#login-form').hidden = signup;
    $('#signup-form').hidden = !signup;
    $$('.auth-tab').forEach(tab => {
        const active = tab.dataset.auth === mode;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
    });
    message('#auth-feedback', '');
}

function configureNavigation() {
    $$('.nav-link').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
    $('#login-shortcut').addEventListener('click', () => {
        setView('home');
        $('#auth-section').scrollIntoView({ behavior: 'smooth' });
    });
    $('#hero-login-button').addEventListener('click', () => {
        $('#auth-section').scrollIntoView({ behavior: 'smooth' });
        setAuthMode('signup');
    });
    $('#hero-order-button').addEventListener('click', () => {
        setView('preorder');
    });
    $('#preorder-login-button').addEventListener('click', () => {
        setView('home');
        $('#auth-section').scrollIntoView({ behavior: 'smooth' });
    });
    $$('.auth-tab').forEach(tab => tab.addEventListener('click', () => setAuthMode(tab.dataset.auth)));
    $('#reload-menu').addEventListener('click', loadMenu);
    $('#reload-campaigns').addEventListener('click', loadCampaigns);
}

function waLink(phone, text) {
    const normalizedPhone = normalizeWaPhone(phone);
    if (!isValidWaPhone(normalizedPhone)) return null;
    return `https://wa.me/${normalizedPhone.slice(1)}?text=${encodeURIComponent(text)}`;
}

function fillPlaceholders(text, profile) {
    return text
        .replace(/\{\{nama\}\}/g, profile.full_name || 'Pelanggan')
        .replace(/\{\{telepon\}\}/g, profile.phone || '');
}

function addWhatsAppLinkActions(container, phone, text, feedbackTarget = '#orders-feedback') {
    container.replaceChildren();
    const link = waLink(phone, text);
    if (!link) {
        const notice = document.createElement('span');
        notice.className = 'muted';
        notice.textContent = 'Nomor WhatsApp pelanggan tidak tersedia atau tidak valid.';
        container.append(notice);
        return false;
    }

    const actions = document.createElement('div');
    actions.className = 'wa-link-actions';
    const open = document.createElement('a');
    open.className = 'button button-dark button-small';
    open.href = link;
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    open.textContent = 'Buka WhatsApp';

    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'button button-outline button-small';
    copy.textContent = 'Salin tautan';
    copy.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(link);
            copy.textContent = 'Disalin';
            setTimeout(() => { copy.textContent = 'Salin tautan'; }, 1200);
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            message(feedbackTarget, `Tautan tidak dapat disalin: ${detail}`, true);
        }
    });

    actions.append(open, copy);
    container.append(actions);
    return true;
}

function renderTemplateSelect() {
    const select = $('#broadcast-template');
    const textarea = $('#broadcast-message');
    if (!select || !textarea) return;
    select.replaceChildren();
    for (const template of broadcastTemplates) {
        const option = document.createElement('option');
        option.value = template.key;
        option.textContent = template.name;
        select.append(option);
    }
    select.value = broadcastTemplates[0].key;
    textarea.value = broadcastTemplates[0].text;
    select.onchange = () => {
        const template = broadcastTemplates.find(item => item.key === select.value);
        textarea.value = template?.text || '';
    };
}

function setSession(session) {
    const previousUserId = state.user?.id;
    const nextUser = session?.user ?? null;
    const userChanged = previousUserId !== nextUser?.id;
    if (userChanged) {
        if (previousUserId) clearNavigationRole(previousUserId);
        profileRequestId += 1;
        profileRequest = null;
        profileRequestUserId = null;
        state.profile = null;
    }
    state.user = nextUser;
    state.authReady = true;
    resolveAuthInitialization?.();
    resolveAuthInitialization = null;
    state.navigationRoleHint = nextUser ? getCachedNavigationRole(nextUser.id) : null;
    updateAccount();
    if (state.user) {
        updateRoleNavigation();
        void loadProfile();
    }
    else {
        state.profile = null;
        updateRoleNavigation();
    }
}

function updateAccount() {
    const label = $('#account-label');
    const login = $('#login-shortcut');
    const logout = $('#logout-button');
    label.textContent = state.profile?.full_name
        || state.user?.user_metadata?.full_name
        || state.user?.email
        || (state.authReady ? 'Belum masuk' : 'Memeriksa sesi...');
    login.hidden = !state.authReady || Boolean(state.user);
    logout.hidden = !state.user;
}

function updateRoleNavigation() {
    const admin = state.profile?.role === 'admin';
    const navigationRole = state.profile?.role || state.navigationRoleHint;
    const navigationAdmin = navigationRole === 'admin';
    const loggedIn = Boolean(state.user);
    const ordersNav = $('[data-view="orders"]');
    $('.menu-label', ordersNav).textContent = navigationAdmin ? 'Pesanan & Rating' : 'Pesanan Saya';
    $('[data-view="broadcast"]').hidden = !navigationAdmin;
    $$('[data-admin-nav]').forEach(link => { link.hidden = !navigationAdmin; });
    $$('[data-customer-nav]').forEach(link => { link.hidden = navigationAdmin || (loggedIn && !navigationRole); });
    $('#orders-eyebrow').textContent = admin ? 'DASHBOARD ADMIN' : 'PESANAN SAYA';
    $('#orders-title').textContent = admin ? 'Kelola pre-order & rating' : 'Pesanan Saya';
    $('#orders-desc').textContent = admin
        ? 'Perbarui status pesanan, lihat penilaian pelayanan, dan siapkan tautan WhatsApp untuk dikirim manual.'
        : 'Pantau status pre-order dan beri rating pelayanan setelah pesanan selesai.';
    $('#preorder-form').hidden = !loggedIn || !supabase;
    $('#preorder-access-notice').hidden = loggedIn && Boolean(supabase);
    $('#broadcast-form').hidden = !admin || !supabase;
    $('#broadcast-access-notice').hidden = admin && Boolean(supabase);
    if (!admin) {
        $('#broadcast-access-notice').textContent = loggedIn
            ? 'Akun ini belum memiliki akses admin untuk membuat atau melihat kampanye.'
            : 'Masuk menggunakan akun admin untuk membuat dan melihat kampanye.';
    }
    if (!supabase) {
        $('#broadcast-access-notice').textContent = 'Hubungkan project Supabase di config.js dan masuk sebagai admin untuk mengaktifkan broadcast.';
    }
    updateAccount();
}

async function loadProfile() {
    if (!supabase || !state.user) return;
    const userId = state.user.id;
    if (state.profile?.id === userId) return;
    if (profileRequestUserId === userId && profileRequest) return profileRequest;

    const requestId = ++profileRequestId;
    profileRequestUserId = userId;
    const request = (async () => {
        const { data, error } = await supabase.from('profiles')
            .select('id, full_name, phone, whatsapp_consent, role')
            .eq('id', userId)
            .single();
        if (state.user?.id !== userId || requestId !== profileRequestId) return;
        if (error) {
            state.profile = null;
            state.navigationRoleHint = null;
            clearNavigationRole(userId);
            updateRoleNavigation();
            message('#auth-feedback', `Profil belum dapat dimuat: ${error.message}`, true);
            return;
        }
        state.profile = data;
        state.navigationRoleHint = data.role;
        rememberNavigationRole(userId, data.role);
        if (data.role === 'admin' && !$('#preorder-view').hidden) setView('home');
        else updateRoleNavigation();
    })();
    profileRequest = request;
    try {
        await request;
    } finally {
        if (requestId === profileRequestId) {
            profileRequest = null;
            profileRequestUserId = null;
        }
    }
}

async function submitLogin(event) {
    event.preventDefault();
    if (!supabase) return showToast('Isi URL dan publishable key Supabase di config.js terlebih dahulu.', true);
    const form = new FormData(event.currentTarget);
    const button = $('button[type="submit"]', event.currentTarget);
    button.disabled = true;
    message('#auth-feedback', 'Sedang masuk...');
    const { data, error } = await supabase.auth.signInWithPassword({
        email: String(form.get('email')).trim(),
        password: String(form.get('password')),
    });
    button.disabled = false;
    if (error) return message('#auth-feedback', error.message, true);
    setSession(data.session);
    message('#auth-feedback', 'Berhasil masuk. Silakan lanjutkan di menu Pre-order.');
}

async function submitSignup(event) {
    event.preventDefault();
    if (!supabase) return showToast('Isi URL dan publishable key Supabase di config.js terlebih dahulu.', true);
    const form = new FormData(event.currentTarget);
    const phone = normalizeWaPhone(String(form.get('phone')).trim());
    if (!isValidWaPhone(phone)) {
        return message('#auth-feedback', WA_PHONE_ERROR, true);
    }
    const button = $('button[type="submit"]', event.currentTarget);
    button.disabled = true;
    message('#auth-feedback', 'Sedang membuat akun...');
    const { data, error } = await supabase.auth.signUp({
        email: String(form.get('email')).trim(),
        password: String(form.get('password')),
        options: {
            data: {
                full_name: String(form.get('full_name')).trim(),
                phone,
                whatsapp_consent: form.get('whatsapp_consent') === 'on',
            },
        },
    });
    button.disabled = false;
    if (error) return message('#auth-feedback', error.message, true);
    if (data.session) {
        setSession(data.session);
        message('#auth-feedback', 'Akun berhasil dibuat. Kamu sekarang bisa membuat pre-order.');
    } else {
        message('#auth-feedback', 'Akun terdaftar. Periksa email untuk konfirmasi, lalu masuk.');
        event.currentTarget.reset();
    }
}

function renderMenu() {
    const list = $('#menu-list');
    if (!state.menu.length) {
        list.innerHTML = '<p class="muted">Belum ada menu yang tersedia. Admin dapat mengisi menu lewat tabel menu_items di Supabase.</p>';
        return;
    }
    list.replaceChildren(...state.menu.map(item => {
        const row = document.createElement('article');
        row.className = 'menu-card';
        const details = document.createElement('div');
        const title = document.createElement('h3');
        title.textContent = item.name;
        const description = document.createElement('p');
        description.textContent = item.description || 'Menu pilihan SUNA.';
        const price = document.createElement('div');
        price.className = 'menu-price';
        price.textContent = currency.format(item.price);
        details.append(title, description, price);
        const controls = document.createElement('div');
        controls.className = 'menu-controls';
        const count = document.createElement('span');
        count.className = 'qty-count';
        count.textContent = String(state.cart.get(item.id)?.quantity ?? 0);
        const minus = document.createElement('button');
        minus.type = 'button';
        minus.className = 'qty-button';
        minus.setAttribute('aria-label', `Kurangi ${item.name}`);
        minus.textContent = '−';
        minus.addEventListener('click', () => changeCart(item.id, -1));
        const plus = document.createElement('button');
        plus.type = 'button';
        plus.className = 'qty-button';
        plus.setAttribute('aria-label', `Tambah ${item.name}`);
        plus.textContent = '+';
        plus.addEventListener('click', () => changeCart(item.id, 1));
        controls.append(minus, count, plus);
        row.append(details, controls);
        return row;
    }));
    renderCart();
}

function changeCart(itemId, delta) {
    const item = state.menu.find(entry => entry.id === itemId);
    if (!item) return;
    const quantity = (state.cart.get(itemId)?.quantity ?? 0) + delta;
    if (quantity <= 0) state.cart.delete(itemId);
    else if (quantity <= 20) state.cart.set(itemId, { item, quantity });
    renderMenu();
}

function renderCart() {
    const summary = $('#cart-summary');
    if (!state.cart.size) {
        summary.innerHTML = '<p class="muted">Belum ada menu dipilih.</p>';
        return;
    }
    const rows = [...state.cart.values()];
    summary.replaceChildren(...rows.map(({ item, quantity }) => {
        const row = document.createElement('div');
        row.className = 'cart-row';
        const name = document.createElement('span');
        name.textContent = `${item.name} × ${quantity}`;
        const price = document.createElement('strong');
        price.textContent = currency.format(item.price * quantity);
        row.append(name, price);
        return row;
    }));
    const total = rows.reduce((sum, { item, quantity }) => sum + item.price * quantity, 0);
    const totalRow = document.createElement('div');
    totalRow.className = 'order-total';
    totalRow.innerHTML = `<span>Perkiraan total</span><span>${currency.format(total)}</span>`;
    summary.append(totalRow);
}

async function loadMenu() {
    if (!supabase) return;
    $('#menu-list').innerHTML = '<p class="muted">Memuat menu...</p>';
    const { data, error } = await supabase.from('menu_items')
        .select('id, name, description, price')
        .eq('is_available', true)
        .order('name');
    if (error) {
        $('#menu-list').textContent = `Menu tidak dapat dimuat: ${error.message}`;
        $('#menu-list').className = 'menu-list form-feedback error';
        return;
    }
    state.menu = data;
    renderMenu();
}

async function submitPreorder(event) {
    event.preventDefault();
    if (!supabase || !state.user) return showToast('Masuk terlebih dahulu untuk membuat pre-order.', true);
    if (!state.cart.size) return message('#preorder-feedback', 'Pilih setidaknya satu menu.', true);
    const form = new FormData(event.currentTarget);
    const pickupAt = new Date(String(form.get('pickup_at')));
    if (Number.isNaN(pickupAt.getTime()) || pickupAt <= new Date()) {
        return message('#preorder-feedback', 'Pilih waktu pengambilan di masa mendatang.', true);
    }
    const items = [...state.cart.values()].map(({ item, quantity }) => ({ menu_item_id: item.id, quantity }));
    const submit = $('button[type="submit"]', event.currentTarget);
    submit.disabled = true;
    message('#preorder-feedback', 'Menyimpan pre-order...');
    const { data, error } = await supabase.rpc('create_preorder', {
        p_items: items,
        p_pickup_at: pickupAt.toISOString(),
        p_notes: String(form.get('notes')).trim() || null,
    });
    submit.disabled = false;
    if (error) return message('#preorder-feedback', error.message, true);
    state.cart.clear();
    event.currentTarget.reset();
    renderMenu();
    message('#preorder-feedback', `Pre-order berhasil dibuat. Nomor pesanan: ${data.order_id}. Total ${currency.format(data.total_amount)}.`);
    showToast('Pre-order berhasil disimpan.');
}

const stars = value => '★'.repeat(value) + '☆'.repeat(5 - value);

async function fetchOrders(admin, withRatings) {
    const columns = 'id, status, pickup_at, notes, total_amount, created_at, profiles(full_name, phone), order_items(item_name, quantity, unit_price)';
    let query = supabase.from('preorders')
        .select(withRatings ? `${columns}, service_ratings(rating, comment)` : columns)
        .order('created_at', { ascending: false })
        .limit(100);
    if (!admin) query = query.eq('customer_id', state.user.id);
    return query;
}

async function loadOrders() {
    if (!supabase || !state.user) return;
    if (!state.profile) await loadProfile();
    const admin = state.profile?.role === 'admin';
    const list = $('#orders-list');
    list.innerHTML = '<p class="muted">Memuat pesanan...</p>';
    let { data, error } = await fetchOrders(admin, true);
    if (error) ({ data, error } = await fetchOrders(admin, false)); // skema rating belum dijalankan
    if (error) {
        list.textContent = `Pesanan tidak dapat dimuat: ${error.message}`;
        return;
    }
    if (admin) await loadRatingSummary();
    else $('#orders-summary').hidden = true;
    if (!data.length) {
        list.innerHTML = admin
            ? '<p class="muted">Belum ada pre-order.</p>'
            : '<p class="muted">Kamu belum punya pesanan. Buat pre-order pertamamu di menu Pre-Order.</p>';
        return;
    }
    list.replaceChildren(...data.map(order => (admin ? renderAdminOrder(order) : renderCustomerOrder(order))));
}

async function loadRatingSummary() {
    const box = $('#orders-summary');
    const { data, error } = await supabase.from('service_ratings').select('rating').limit(1000);
    if (error) { box.hidden = true; return; }
    box.hidden = false;
    if (!data.length) {
        box.textContent = 'Belum ada rating pelayanan dari pelanggan.';
        return;
    }
    const average = data.reduce((sum, item) => sum + item.rating, 0) / data.length;
    box.textContent = `Rata-rata rating pelayanan: ${average.toFixed(1)} / 5 (${stars(Math.round(average))}) dari ${data.length} penilaian.`;
}

function ratingOf(order) {
    const rating = order.service_ratings;
    return Array.isArray(rating) ? rating[0] : rating;
}

function orderSummaryText(order) {
    return `${order.order_items.map(item => `${item.item_name} × ${item.quantity}`).join(', ')} · ${currency.format(order.total_amount)}${order.notes ? ` · Catatan: ${order.notes}` : ''}`;
}

function statusBadge(order) {
    const badge = document.createElement('span');
    badge.className = `status-pill${order.status === 'cancelled' ? ' cancelled' : ''}`;
    badge.textContent = statusNames[order.status] || order.status;
    return badge;
}

function ratingDisplay(rating) {
    const box = document.createElement('div');
    box.className = 'rating-display';
    const line = document.createElement('p');
    line.innerHTML = '<span class="stars"></span> <span class="rating-value"></span>';
    $('.stars', line).textContent = stars(rating.rating);
    $('.rating-value', line).textContent = `${rating.rating}/5`;
    box.append(line);
    if (rating.comment) {
        const comment = document.createElement('p');
        comment.className = 'rating-comment';
        comment.textContent = `“${rating.comment}”`;
        box.append(comment);
    }
    return box;
}

function renderCustomerOrder(order) {
    const article = document.createElement('article');
    article.className = 'order-card';
    const head = document.createElement('div');
    head.className = 'order-card-head';
    const detail = document.createElement('div');
    const name = document.createElement('h3');
    name.textContent = `Pesanan ${new Date(order.created_at).toLocaleDateString('id-ID', { dateStyle: 'medium' })}`;
    const meta = document.createElement('p');
    meta.textContent = `Pengambilan: ${new Date(order.pickup_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}`;
    detail.append(name, meta);
    head.append(detail, statusBadge(order));
    const items = document.createElement('p');
    items.className = 'order-items';
    items.textContent = orderSummaryText(order);
    article.append(head, items);
    const rating = ratingOf(order);
    if (rating) {
        const done = document.createElement('div');
        done.className = 'rating-box';
        const title = document.createElement('p');
        title.className = 'rating-title';
        title.textContent = 'Penilaianmu untuk pelayanan kami';
        done.append(title, ratingDisplay(rating));
        article.append(done);
    } else if (order.status === 'completed') {
        article.append(renderRatingForm(order));
    } else if (order.status !== 'cancelled') {
        const hint = document.createElement('p');
        hint.className = 'muted';
        hint.textContent = 'Rating pelayanan dapat diberikan setelah pesanan selesai.';
        article.append(hint);
    }
    return article;
}

function renderRatingForm(order) {
    const box = document.createElement('div');
    box.className = 'rating-box';
    const title = document.createElement('p');
    title.className = 'rating-title';
    title.textContent = 'Bagaimana pelayanan kami?';
    const picker = document.createElement('div');
    picker.className = 'star-input';
    picker.setAttribute('role', 'radiogroup');
    picker.setAttribute('aria-label', 'Rating pelayanan 1 sampai 5 bintang');
    let selected = 0;
    const buttons = [1, 2, 3, 4, 5].map(value => {
        const star = document.createElement('button');
        star.type = 'button';
        star.className = 'star-button';
        star.textContent = '★';
        star.setAttribute('role', 'radio');
        star.setAttribute('aria-label', `${value} bintang`);
        star.setAttribute('aria-checked', 'false');
        star.addEventListener('click', () => {
            selected = value;
            buttons.forEach((button, index) => {
                button.classList.toggle('on', index < value);
                button.setAttribute('aria-checked', String(index + 1 === value));
            });
        });
        picker.append(star);
        return star;
    });
    const comment = document.createElement('textarea');
    comment.rows = 2;
    comment.maxLength = 500;
    comment.placeholder = 'Komentar (opsional)';
    const submit = document.createElement('button');
    submit.type = 'button';
    submit.className = 'button button-dark button-small';
    submit.textContent = 'Kirim rating';
    submit.addEventListener('click', () => submitRating(order, selected, comment.value.trim(), submit));
    box.append(title, picker, comment, submit);
    return box;
}

async function submitRating(order, rating, comment, button) {
    if (!rating) return message('#orders-feedback', 'Pilih jumlah bintang terlebih dahulu.', true);
    button.disabled = true;
    const { error } = await supabase.from('service_ratings').insert({
        preorder_id: order.id,
        customer_id: state.user.id,
        rating,
        comment: comment || null,
    });
    button.disabled = false;
    if (error) {
        const text = error.code === '23505' ? 'Pesanan ini sudah kamu nilai.' : `Rating gagal dikirim: ${error.message}`;
        return message('#orders-feedback', text, true);
    }
    message('#orders-feedback', 'Terima kasih! Rating pelayananmu sudah tersimpan.');
    showToast('Rating terkirim.');
    loadOrders();
}

function renderAdminOrder(order) {
    const article = document.createElement('article');
    article.className = 'order-card';
    const head = document.createElement('div');
    head.className = 'order-card-head';
    const detail = document.createElement('div');
    const name = document.createElement('h3');
    name.textContent = order.profiles?.full_name || 'Pelanggan';
    const meta = document.createElement('p');
    meta.textContent = `${maskPhone(order.profiles?.phone)} · ${new Date(order.pickup_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}`;
    const items = document.createElement('p');
    items.className = 'order-items';
    items.textContent = orderSummaryText(order);
    detail.append(name, meta);
    head.append(detail, statusBadge(order));
    article.append(head, items);
    const rating = ratingOf(order);
    if (rating) article.append(ratingDisplay(rating));
    const controls = document.createElement('div');
    controls.className = 'order-admin-controls';
    const selectLabel = document.createElement('label');
    selectLabel.textContent = 'Ubah status';
    const select = document.createElement('select');
    select.setAttribute('aria-label', `Status pesanan ${order.id}`);
    for (const [value, label] of Object.entries(statusNames)) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        option.selected = value === order.status;
        select.append(option);
    }
    selectLabel.append(select);
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'button button-dark';
    save.textContent = 'Simpan status';
    save.addEventListener('click', () => updateOrder(order, select.value, save));
    const actions = document.createElement('div');
    actions.className = 'order-admin-actions';
    actions.append(save);
    const waActions = document.createElement('div');
    waActions.className = 'order-whatsapp-actions';
    waActions.id = `wa-link-${order.id}`;
    actions.append(waActions);
    controls.append(selectLabel, actions);
    article.append(controls);
    return article;
}

async function updateOrder(order, status, button) {
    button.disabled = true;
    const { error } = await supabase.from('preorders').update({ status }).eq('id', order.id);
    button.disabled = false;
    if (error) return message('#orders-feedback', `Status gagal disimpan: ${error.message}`, true);
    await loadOrders();
    const customerName = order.profiles?.full_name || 'Pelanggan';
    const statusLabel = statusNames[status] || status;
    const text = `Halo ${customerName}, pesanan kamu di SUNA (No ${order.id}) ${statusLabel != "sedang disiapkan" ? "sudah" : ""} ${statusLabel}.`;
    const container = $(`#wa-link-${order.id}`);
    if (!container || !addWhatsAppLinkActions(container, order.profiles?.phone, text)) {
        return message('#orders-feedback', 'Status pesanan tersimpan, tetapi tautan WhatsApp tidak dapat dibuat.', true);
    }
    message('#orders-feedback', 'Status tersimpan. Tautan WhatsApp siap dibuka atau disalin; pesan harus dikirim manual.');
}

async function submitBroadcast(event) {
    event.preventDefault();
    if (!supabase || state.profile?.role !== 'admin') return showToast('Fitur ini hanya tersedia untuk admin.', true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const templateKey = String(form.get('template_key') || 'custom').trim();
    const broadcastMessage = String(form.get('broadcast_message') || '').trim();
    if (!broadcastMessage) return message('#broadcast-feedback', 'Pesan broadcast tidak boleh kosong.', true);
    if (form.get('confirm_optin') !== 'on') return message('#broadcast-feedback', 'Pastikan penerima sudah menyetujui promo.', true);

    const button = $('button[type="submit"]', formElement);
    button.disabled = true;
    message('#broadcast-feedback', 'Membuat kampanye...');
    const { error } = await supabase.rpc('create_broadcast_campaign', {
        p_template_name: templateKey || 'custom',
        p_template_language: 'id',
        p_template_parameters: [],
        p_message: broadcastMessage,
        p_scope: 'all_opted_in',
    });
    if (error) {
        button.disabled = false;
        return message('#broadcast-feedback', `Gagal membuat kampanye: ${error.message}`, true);
    }

    const { data: recipients, error: recipientsError } = await supabase.from('profiles')
        .select('id, full_name, phone')
        .eq('whatsapp_consent', true)
        .not('phone', 'is', null);
    if (recipientsError) {
        button.disabled = false;
        return message('#broadcast-feedback', `Kampanye tersimpan, tetapi penerima gagal dimuat: ${recipientsError.message}`, true);
    }

    const validRecipients = (recipients || []).filter(profile => isValidWaPhone(normalizeWaPhone(profile.phone)));
    if (!validRecipients.length) {
        button.disabled = false;
        return message('#broadcast-feedback', 'Tidak ada pelanggan yang menyetujui promo dengan nomor WhatsApp valid.', true);
    }

    renderBroadcastLinks(validRecipients, broadcastMessage);
    formElement.reset();
    renderTemplateSelect();
    message('#broadcast-feedback', `${validRecipients.length} tautan siap dibuka. Kirim setiap pesan secara manual di WhatsApp.`);
    await loadCampaigns();
    button.disabled = false;
}

function renderBroadcastLinks(recipients, broadcastMessage) {
    const container = $('#broadcast-links');
    container.replaceChildren();
    if (!recipients.length) return;

    const perPage = 20;
    let currentPage = 0;
    function renderPage() {
        const start = currentPage * perPage;
        const pageRecipients = recipients.slice(start, start + perPage);
        const info = document.createElement('p');
        info.className = 'muted';
        info.textContent = `Halaman ${currentPage + 1} dari ${Math.ceil(recipients.length / perPage)}`;
        container.append(info);

        for (const profile of pageRecipients) {
            const personalizedMessage = fillPlaceholders(broadcastMessage, profile);
            const row = document.createElement('div');
            row.className = 'broadcast-link-row';
            const details = document.createElement('div');
            const name = document.createElement('strong');
            name.textContent = profile.full_name || 'Pelanggan';
            const phone = document.createElement('span');
            phone.className = 'muted';
            phone.textContent = maskPhone(profile.phone);
            const preview = document.createElement('span');
            preview.className = 'muted';
            preview.textContent = personalizedMessage.slice(0, 60) + (personalizedMessage.length > 60 ? '…' : '');
            details.append(name, phone, preview);
            const actions = document.createElement('div');
            actions.className = 'broadcast-link-actions';
            addWhatsAppLinkActions(actions, profile.phone, personalizedMessage, '#broadcast-feedback');
            row.append(details, actions);
            container.append(row);
        }

        if (start + perPage < recipients.length) {
            const next = document.createElement('button');
            next.type = 'button';
            next.className = 'button button-outline button-small';
            next.textContent = 'Lihat penerima selanjutnya';
            next.addEventListener('click', () => {
                container.replaceChildren();
                currentPage += 1;
                renderPage();
            });
            container.append(next);
        }
    }
    renderPage();
}

async function loadCampaigns() {
    if (!supabase || state.profile?.role !== 'admin') return;
    const list = $('#campaign-list');
    const { data, error } = await supabase.from('broadcast_campaigns')
        .select('id, template_name, message, status, created_at')
        .order('created_at', { ascending: false })
        .limit(10);
    if (error) {
        list.textContent = `Riwayat kampanye gagal dimuat: ${error.message}`;
        return;
    }
    if (!data.length) {
        list.innerHTML = '<p class="muted">Belum ada kampanye.</p>';
        return;
    }
    list.replaceChildren(...data.map(campaign => {
        const row = document.createElement('div');
        row.className = 'campaign-row';
        const title = document.createElement('strong');
        title.textContent = campaign.template_name || 'Pesan khusus';
        const preview = campaign.message ? campaign.message.slice(0, 60) + (campaign.message.length > 60 ? '…' : '') : '';
        const detail = document.createElement('p');
        detail.textContent = `${campaign.status} · ${preview ? `"${preview}"` : 'Pesan kampanye lama tidak tersimpan'} · ${new Date(campaign.created_at).toLocaleString('id-ID')}`;
        row.append(title, detail);
        if (campaign.status !== 'completed' && campaign.message) {
            const reopen = document.createElement('button');
            reopen.type = 'button';
            reopen.className = 'button button-outline';
            reopen.textContent = 'Buka tautan kampanye';
            reopen.addEventListener('click', async () => {
                reopen.disabled = true;
                const { data: recipients, error: recipientsError } = await supabase.from('profiles')
                    .select('id, full_name, phone')
                    .eq('whatsapp_consent', true)
                    .not('phone', 'is', null);
                reopen.disabled = false;
                if (recipientsError) return message('#broadcast-feedback', `Penerima gagal dimuat: ${recipientsError.message}`, true);
                const validRecipients = (recipients || []).filter(profile => isValidWaPhone(normalizeWaPhone(profile.phone)));
                renderBroadcastLinks(validRecipients, campaign.message);
                message('#broadcast-feedback', `${validRecipients.length} tautan siap dibuka. Kirim setiap pesan secara manual di WhatsApp.`);
            });
            row.append(reopen);

            const complete = document.createElement('button');
            complete.type = 'button';
            complete.className = 'button button-dark';
            complete.textContent = 'Tandai selesai';
            complete.addEventListener('click', () => markCampaignComplete(campaign.id, complete));
            row.append(complete);
        }
        return row;
    }));
}

async function markCampaignComplete(campaignId, button) {
    button.disabled = true;
    const { error } = await supabase.from('broadcast_campaigns')
        .update({ status: 'completed' }).eq('id', campaignId);
    button.disabled = false;
    if (error) return message('#broadcast-feedback', `Kampanye gagal ditandai selesai: ${error.message}`, true);
    message('#broadcast-feedback', 'Kampanye ditandai selesai.');
    await loadCampaigns();
}

function attachForms() {
    $('#login-form').addEventListener('submit', submitLogin);
    $('#signup-form').addEventListener('submit', submitSignup);
    $('#preorder-form').addEventListener('submit', submitPreorder);
    $('#broadcast-form').addEventListener('submit', submitBroadcast);
    $('#logout-button').addEventListener('click', async () => {
        const { error } = await supabase.auth.signOut();
        if (error) return showToast(`Gagal keluar: ${error.message}`, true);
        setSession(null);
        showToast('Kamu sudah keluar.');
        setView('home');
    });
}

async function initialize() {
    configureNavigation();
    if (!clientConfigured) {
        state.authReady = true;
        $('#menu-list').innerHTML = '<p class="muted">Hubungkan Supabase dengan mengisi config.js untuk mengaktifkan fitur.</p>';
        attachForms();
        updateRoleNavigation();
        const requestedView = window.location.hash.slice(1);
        const queryView = new URLSearchParams(window.location.search).get('view');
        const initialView = views.includes(queryView) ? queryView : requestedView;
        if (views.includes(initialView)) setView(initialView);
        return;
    }
    attachForms();
    const revisionAtSessionCheck = authEventRevision;
    supabase.auth.onAuthStateChange((_event, nextSession) => {
        const eventRevision = ++authEventRevision;
        setTimeout(() => {
            if (eventRevision === authEventRevision) setSession(nextSession);
        }, 0);
    });
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) showToast(`Sesi gagal diperiksa: ${error.message}`, true);
    if (authEventRevision === revisionAtSessionCheck) setSession(session);
    await authInitialization;
    await loadProfile();
    const queryView = new URLSearchParams(window.location.search).get('view');
    const requestedView = views.includes(queryView) ? queryView : window.location.hash.slice(1);
    if (views.includes(requestedView)) setView(requestedView);
}

initialize();
