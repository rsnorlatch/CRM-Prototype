import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const clientConfigured = !SUPABASE_URL.includes('YOUR_PROJECT_ID')
    && !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_PUBLISHABLE_KEY');
const supabase = clientConfigured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const views = ['home', 'preorder', 'orders', 'broadcast'];
const state = { user: null, profile: null, menu: [], cart: new Map(), toastTimer: null };
const currency = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const statusNames = {
    pending: 'Menunggu konfirmasi',
    confirmed: 'Dikonfirmasi',
    preparing: 'Sedang disiapkan',
    ready: 'Siap diambil',
    completed: 'Selesai',
    cancelled: 'Dibatalkan',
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
    if (view === 'orders' && state.profile?.role !== 'admin') view = 'home';
    for (const name of views) $(`#${name}-view`).hidden = name !== view;
    $$('.nav-link').forEach(button => button.classList.toggle('active', button.dataset.view === view));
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

function normalizePhone(raw) {
    const digits = raw.replace(/\D/g, '');
    if (digits.startsWith('0')) return `+62${digits.slice(1)}`;
    if (digits.startsWith('62')) return `+${digits}`;
    return `+${digits}`;
}

function maskPhone(phone) {
    if (!phone || phone.length < 8) return '—';
    return `${phone.slice(0, 5)}****${phone.slice(-3)}`;
}

function phoneForWa(raw) {
    const normalized = normalizePhone(raw);
    return normalized.replace(/^\+/, '');
}

function waLink(phone, text) {
    return `https://wa.me/${phoneForWa(phone)}?text=${encodeURIComponent(text)}`;
}

function fillPlaceholders(text, profile) {
    return text
        .replace(/\{\{nama\}\}/g, profile.full_name || 'Pelanggan')
        .replace(/\{\{telepon\}\}/g, profile.phone || '');
}

function setSession(session) {
    state.user = session?.user ?? null;
    updateAccount();
    if (state.user) loadProfile();
    else {
        state.profile = null;
        updateRoleNavigation();
    }
}

function updateAccount() {
    const label = $('#account-label');
    const login = $('#login-shortcut');
    const logout = $('#logout-button');
    label.textContent = state.profile?.full_name || state.user?.email || 'Belum masuk';
    login.hidden = Boolean(state.user);
    logout.hidden = !state.user;
}

function updateRoleNavigation() {
    const admin = state.profile?.role === 'admin';
    const loggedIn = Boolean(state.user);
    $('[data-view="preorder"]').hidden = false;
    $('[data-view="orders"]').hidden = !admin;
    $('[data-view="broadcast"]').hidden = false;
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
    $('#account-label').textContent = state.profile?.full_name || state.user?.email || 'Belum masuk';
}

function renderTemplateSelect() {
    const select = $('#broadcast-template');
    const textarea = $('#broadcast-message');
    if (!select || !textarea) return;
    select.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Pilih template pesan';
    placeholder.disabled = true;
    placeholder.selected = true;
    select.appendChild(placeholder);
    for (const tmpl of broadcastTemplates) {
        const option = document.createElement('option');
        option.value = tmpl.key;
        option.textContent = tmpl.name;
        select.appendChild(option);
    }
    select.addEventListener('change', () => {
        const tmpl = broadcastTemplates.find(t => t.key === select.value);
        textarea.value = tmpl ? tmpl.text : '';
    });
    textarea.value = broadcastTemplates[0]?.text || '';
}

async function loadProfile() {
    if (!supabase || !state.user) return;
    const { data, error } = await supabase.from('profiles')
        .select('id, full_name, phone, whatsapp_consent, role')
        .eq('id', state.user.id)
        .single();
    if (error) {
        message('#auth-feedback', `Profil belum dapat dimuat: ${error.message}`, true);
        return;
    }
    state.profile = data;
    updateRoleNavigation();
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
    const phone = normalizePhone(String(form.get('phone')).trim());
    if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
        return message('#auth-feedback', 'Masukkan nomor WhatsApp yang valid, misalnya +6281234567890.', true);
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

async function loadOrders() {
    if (!supabase || state.profile?.role !== 'admin') return;
    const list = $('#orders-list');
    list.innerHTML = '<p class="muted">Memuat pesanan...</p>';
    const { data, error } = await supabase.from('preorders')
        .select('id, status, pickup_at, notes, total_amount, created_at, profiles(full_name, phone), order_items(item_name, quantity, unit_price)')
        .order('created_at', { ascending: false })
        .limit(100);
    if (error) {
        list.textContent = `Pesanan tidak dapat dimuat: ${error.message}`;
        return;
    }
    if (!data.length) {
        list.innerHTML = '<p class="muted">Belum ada pre-order.</p>';
        return;
    }
    list.replaceChildren(...data.map(order => {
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
        items.textContent = `${order.order_items.map(item => `${item.item_name} × ${item.quantity}`).join(', ')} · ${currency.format(order.total_amount)}${order.notes ? ` · Catatan: ${order.notes}` : ''}`;
        const badge = document.createElement('span');
        badge.className = `status-pill${order.status === 'cancelled' ? ' cancelled' : ''}`;
        badge.textContent = statusNames[order.status] || order.status;
        detail.append(name, meta);
        head.append(detail, badge);
        article.append(head, items);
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
        const templateLabel = document.createElement('label');
        templateLabel.textContent = 'Template WA (opsional)';
        const template = document.createElement('input');
        template.type = 'text';
        template.placeholder = 'suna_order_update';
        template.pattern = '[a-zA-Z0-9_]+';
        templateLabel.append(template);
        const save = document.createElement('button');
        save.type = 'button';
        save.className = 'button button-dark';
        save.textContent = 'Simpan status';
        save.addEventListener('click', () => updateOrder(order, select.value, template.value.trim(), save));
        controls.append(selectLabel, templateLabel, save);

        const waLinkContainer = document.createElement('div');
        waLinkContainer.id = `wa-link-${order.id}`;
        waLinkContainer.className = 'wa-link-container';
        controls.append(waLinkContainer);
        article.append(controls);
        return article;
    }));
}

async function updateOrder(order, status, templateName, button) {
    button.disabled = true;
    const { error } = await supabase.from('preorders').update({ status }).eq('id', order.id);
    button.disabled = false;
    if (error) return message('#orders-feedback', `Status gagal disimpan: ${error.message}`, true);
    message('#orders-feedback', 'Status tersimpan. Menyiapkan tautan WhatsApp...');

    // Fetch fresh order data so the wa.me message reflects the current database state
    // (the `order` closure object may be stale after previous saves).
    let freshOrder = order;
    try {
        const { data, error: fetchError } = await supabase
            .from('preorders')
            .select('id, profiles(full_name, phone)')
            .eq('id', order.id)
            .single();
        if (!fetchError && data) {
            freshOrder = data;
        } else {
            console.log('updateOrder: failed to fetch fresh order data', fetchError);
        }
    } catch (e) {
        console.log('updateOrder: exception fetching fresh order data', e);
    }
    message('#orders-feedback', 'Mengambil data pelanggan...');

    const customer = freshOrder.profiles || {};
    const customerName = customer.full_name || 'Pelanggan';
    const customerPhone = customer.phone || '';
    const statusLabel = statusNames[status] || status;

    const waText = `Halo ${customerName}, pesanan kamu di SUNA (No ${freshOrder.id}) sudah ${statusLabel}.`;

    // Refresh order list first so that fresh wa-link-${order.id} containers exist in the DOM,
    // then populate the wa.me link container for this order after the refresh.
    await loadOrders();

    const waContainer = $(`#wa-link-${order.id}`);
    if (waContainer) {
        waContainer.replaceChildren();
        if (!customerPhone) {
            const notice = document.createElement('span');
            notice.className = 'muted';
            notice.textContent = 'Nomor WhatsApp pelanggan tidak tersedia.';
            waContainer.append(notice);
            message('#orders-feedback', `Status tersimpan, tetapi nomor WhatsApp pelanggan tidak tersedia.`);
            return;
        }

        const link = waLink(customerPhone, waText);
        console.log('updateOrder: wa.me link for order', { order_id: freshOrder.id, phone: customerPhone, link });

        const actions = document.createElement('div');
        actions.className = 'wa-link-actions';
        actions.style.marginTop = '6px';

        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'button button-dark button-small';
        open.textContent = 'Buka WhatsApp';
        open.addEventListener('click', () => {
            location.href = link;
        });

        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'button button-outline button-small';
        copy.textContent = 'Salin tautan';
        copy.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(link);
                const before = copy.textContent;
                copy.textContent = 'Disalin';
                setTimeout(() => { copy.textContent = before; }, 1200);
            } catch { }
        });

        actions.append(open, copy);
        waContainer.append(actions);

        message('#orders-feedback', 'Tautan WhatsApp siap.');
    }
}

async function submitBroadcast(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!formElement) {
        message('#broadcast-feedback', 'Gagal mengakses formulir broadcast.', true);
        return;
    }
    console.log('submitBroadcast: called');
    if (!supabase || state.profile?.role !== 'admin') return showToast('Fitur ini hanya tersedia untuk admin.', true);
    const form = new FormData(formElement);
    const templateKey = String(form.get('template_key')).trim();
    const broadcastMessage = String(form.get('broadcast_message')).trim();
    const confirmOptin = form.get('confirm_optin') === 'on';
    if (!broadcastMessage) {
        return message('#broadcast-feedback', 'Pesan broadcast tidak boleh kosong.', true);
    }
    if (!confirmOptin) {
        return message('#broadcast-feedback', 'Harap centang persetujuan promo terlebih dahulu.', true);
    }
    const button = $('button[type="submit"]', formElement);
    try {
        if (button) button.disabled = true;
        console.log('submitBroadcast: starting', { templateKey, messageLength: broadcastMessage.length });
        message('#broadcast-feedback', 'Membuat kampanye...');

        const { data: campaignId, error } = await supabase.rpc('create_broadcast_campaign', {
            p_template_name: templateKey || 'custom',
            p_template_language: 'id',
            p_template_parameters: [],
            p_message: broadcastMessage,
            p_scope: 'all_opted_in',
        });
        console.log('submitBroadcast: RPC result', { campaignId, error });
        if (error) {
            if (button) button.disabled = false;
            return message('#broadcast-feedback', `Gagal membuat kampanye: ${error.message}`, true);
        }
        message('#broadcast-feedback', `Kampanye dibuat (ID: ${campaignId}). Memuat penerima...`);

        const { data: recipients, error: recipientsError } = await supabase
            .from('profiles')
            .select('id, full_name, phone')
            .eq('whatsapp_consent', true)
            .not('phone', 'is', null);
        console.log('submitBroadcast: recipients fetched', { count: recipients?.length, error: recipientsError });
        if (recipientsError) {
            if (button) button.disabled = false;
            return message('#broadcast-feedback', `Gagal memuat penerima: ${recipientsError.message}`, true);
        }
        if (!recipients || !recipients.length) {
            if (button) button.disabled = false;
            message('#broadcast-feedback', 'Tidak ada pelanggan dengan persetujuan promo dan nomor WhatsApp yang valid.');
            return;
        }
        message('#broadcast-feedback', `Ditemukan ${recipients.length} penerima. Menghasilkan tautan WA...`);

        renderBroadcastLinks(campaignId, recipients, broadcastMessage);
        message('#broadcast-feedback', `${recipients.length} tautan WhatsApp siap dibuka. Buka setiap tautan di WhatsApp dan kirim secara manual.`);

        // Only reset form after successful rendering so user can see the links first
        if (formElement) formElement.reset();
        $('#broadcast-template').value = '';
        $('#broadcast-message').value = broadcastTemplates[0]?.text || '';
        await loadCampaigns();
        if (button) button.disabled = false;
    } catch (err) {
        console.log('submitBroadcast: unexpected error', err);
        if (button) button.disabled = false;
        message('#broadcast-feedback', `Terjadi kesalahan: ${err instanceof Error ? err.message : String(err)}`, true);
    }
}

function renderBroadcastLinks(campaignId, recipients, message) {
    const container = $('#broadcast-links');
    const feedback = $('#broadcast-feedback');
    if (!container || !feedback) {
        console.log('renderBroadcastLinks: missing DOM elements', { container: !!container, feedback: !!feedback });
        return;
    }
    container.replaceChildren();
    if (!recipients || !recipients.length) {
        feedback.textContent = 'Tidak ada penerima yang memiliki nomor WhatsApp dan menyetujui kontak promo.';
        feedback.classList.remove('error');
        return;
    }
    feedback.textContent = `${recipients.length} tautan WhatsApp siap dibuka. Buka setiap tautan di WhatsApp dan kirim secara manual.`;
    feedback.classList.remove('error');

    const perPage = 20;
    let currentPage = 0;

    function render() {
        const start = currentPage * perPage;
        const pageRecipients = recipients.slice(start, start + perPage);
        const totalPages = Math.ceil(recipients.length / perPage);

        const info = document.createElement('p');
        info.className = 'muted';
        info.textContent = `Halaman ${currentPage + 1} dari ${totalPages}`;
        container.append(info);

        const frag = document.createDocumentFragment();
        for (const profile of pageRecipients) {
            const row = document.createElement('div');
            row.className = 'broadcast-link-row';
            const filled = fillPlaceholders(message, profile);
            const link = waLink(profile.phone, filled);
            console.log('renderBroadcastLinks: link for', profile.full_name || 'Pelanggan', profile.phone, link);

            const name = document.createElement('strong');
            name.textContent = profile.full_name || 'Pelanggan';

            const phone = document.createElement('span');
            phone.className = 'muted';
            phone.textContent = maskPhone(profile.phone);

            const preview = document.createElement('span');
            preview.className = 'muted';
            preview.textContent = filled.slice(0, 60) + (filled.length > 60 ? '…' : '');

            const open = document.createElement('button');
            open.type = 'button';
            open.className = 'button button-dark button-small';
            open.textContent = 'Buka WhatsApp';
            open.addEventListener('click', () => {
                location.href = link;
            });

            const copy = document.createElement('button');
            copy.type = 'button';
            copy.className = 'button button-outline button-small';
            copy.textContent = 'Salin tautan';
            copy.addEventListener('click', async () => {
                try {
                    await navigator.clipboard.writeText(link);
                    const before = copy.textContent;
                    copy.textContent = 'Disalin';
                    setTimeout(() => { copy.textContent = before; }, 1200);
                } catch { }
            });

            const actions = document.createElement('div');
            actions.className = 'broadcast-link-actions';
            actions.append(open, copy);
            row.append(name, phone, preview, actions);
            frag.append(row);
        }
        container.append(frag);

        if (start + perPage < recipients.length) {
            const next = document.createElement('button');
            next.type = 'button';
            next.className = 'button button-outline button-small';
            next.textContent = 'Lihat penerima selanjutnya';
            next.addEventListener('click', () => {
                container.replaceChildren();
                currentPage += 1;
                render();
            });
            container.append(next);
        }
    }
    render();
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
        detail.textContent = `${campaign.status} · ${preview ? `"${preview}"` : ''} · ${new Date(campaign.created_at).toLocaleString('id-ID')}`;
        row.append(title, detail);
        if (campaign.status !== 'completed') {
            const reopen = document.createElement('button');
            reopen.type = 'button';
            reopen.className = 'button button-outline';
            reopen.textContent = 'Buka tautan kampanye';
            reopen.addEventListener('click', () => {
                reopen.disabled = true;
                reopen.textContent = 'Memuat...';
                supabase.from('profiles')
                    .select('id, full_name, phone')
                    .eq('whatsapp_consent', true)
                    .not('phone', 'is', null)
                    .then(({ data: recipients, error: err }) => {
                        reopen.disabled = false;
                        reopen.textContent = 'Buka tautan kampanye';
                        if (err) {
                            message('#broadcast-feedback', `Gagal memuat penerima: ${err.message}`, true);
                            return;
                        }
                        renderBroadcastLinks(campaign.id, recipients || [], campaign.message || '');
                    });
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
    if (error) return message('#broadcast-feedback', `Gagal menyelesaikan kampanye: ${error.message}`, true);
    message('#broadcast-feedback', 'Kampanye ditandai selesai.');
    await loadCampaigns();
}

function attachForms() {
    $('#login-form').addEventListener('submit', submitLogin);
    $('#signup-form').addEventListener('submit', submitSignup);
    $('#preorder-form').addEventListener('submit', submitPreorder);
    $('#broadcast-form').addEventListener('submit', submitBroadcast);
    console.log('attachForms: broadcast-form submit listener bound');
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
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) showToast(`Sesi gagal diperiksa: ${error.message}`, true);
    setSession(session);
    if (session) await loadProfile();
    supabase.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession);
    });
    const queryView = new URLSearchParams(window.location.search).get('view');
    const requestedView = views.includes(queryView) ? queryView : window.location.hash.slice(1);
    if (views.includes(requestedView)) setView(requestedView);
}

initialize();
