-- ============================================================================
-- Migrasi: Broadcast WhatsApp dari WhatsApp Business API (Edge Function)
-- ke sistem tautan wa.me (pengiriman manual via WhatsApp Web/Desktop/Seluler)
--
-- Jalankan file ini di Supabase Studio > SQL Editor.
-- ============================================================================

-- 1. Tambahkan kolom baru pada broadcast_campaigns untuk menyimpan isi pesan
--    dan cakupan penerima (scope). Kolom template_* dipertahankan untuk
--    kompatibilitas dengan riwayat kampanye lama.
ALTER TABLE public.broadcast_campaigns
    ADD COLUMN IF NOT EXISTS message text NOT NULL DEFAULT '';

ALTER TABLE public.broadcast_campaigns
    ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'all_opted_in';

COMMENT ON COLUMN public.broadcast_campaigns.message IS 'Isi pesan broadcast yang akan diisi ke tautan wa.me.';
COMMENT ON COLUMN public.broadcast_campaigns.scope IS 'Cakupan penerima, saat ini hanya all_opted_in.';

-- 2. Perbarui fungsi RPC create_broadcast_campaign agar menerima p_message
--    dan p_scope, serta memvalidasi bahwa pesan tidak kosong.
CREATE OR REPLACE FUNCTION public.create_broadcast_campaign(
    p_template_name text,
    p_template_language text DEFAULT 'id',
    p_template_parameters jsonb DEFAULT '[]'::jsonb,
    p_message text DEFAULT '',
    p_scope text DEFAULT 'all_opted_in'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_campaign_id uuid;
    v_admin_id uuid := auth.uid();
BEGIN
    IF v_admin_id IS NULL OR NOT public.is_admin() THEN
        RAISE EXCEPTION 'Hanya admin yang dapat membuat broadcast.';
    END IF;

    IF p_template_name !~ '^[A-Za-z0-9_]{1,100}$'
       OR p_template_language !~ '^[A-Za-z0-9_-]{1,20}$'
       OR jsonb_typeof(p_template_parameters) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Template atau parameter tidak valid.';
    END IF;

    IF trim(p_message) = '' THEN
        RAISE EXCEPTION 'Pesan broadcast tidak boleh kosong.';
    END IF;

    IF jsonb_array_length(p_template_parameters) > 10
       OR EXISTS (
           SELECT 1
           FROM jsonb_array_elements(p_template_parameters) AS parameter(value)
           WHERE jsonb_typeof(parameter.value) <> 'string'
              OR char_length(parameter.value #>> '{}') > 500
       ) THEN
        RAISE EXCEPTION 'Template atau parameter tidak valid.';
    END IF;

    INSERT INTO public.broadcast_campaigns (
        created_by,
        template_name,
        template_language,
        template_parameters,
        message,
        scope
    )
    VALUES (
        v_admin_id,
        p_template_name,
        p_template_language,
        p_template_parameters,
        p_message,
        p_scope
    )
    RETURNING id INTO v_campaign_id;

    -- Buat entri penerima dari semua pelanggan yang menyetujui promo dan punya nomor WA
    INSERT INTO public.broadcast_deliveries (campaign_id, profile_id)
    SELECT v_campaign_id, p.id
    FROM public.profiles p
    WHERE p.whatsapp_consent IS TRUE
      AND p.phone ~ '^[+][1-9][0-9]{7,14}$';

    IF NOT EXISTS (
        SELECT 1 FROM public.broadcast_deliveries d WHERE d.campaign_id = v_campaign_id
    ) THEN
        RAISE EXCEPTION 'Belum ada pelanggan dengan persetujuan promo dan nomor WhatsApp valid.';
    END IF;

    RETURN v_campaign_id;
END;
$$;

-- 3. Berikan izin eksekusi pada fungsi yang diperbarui untuk role authenticated
GRANT EXECUTE ON FUNCTION public.create_broadcast_campaign(text, text, jsonb, text, text) TO authenticated;

-- 4. Catatan:
--    - Tabel public.broadcast_deliveries tetap ada sebagai riwayat, tetapi
--      aplikasi baru tidak lagi menggunakannya untuk menentukan kiriman.
--      Pengiriman kini dilakukan secara manual oleh admin melalui tautan
--      https://wa.me/<nomor>?text=<pesan> yang dihasilkan di sisi klien (app.js).
--    - Kampanye lama yang dibuat sebelum migrasi ini akan memiliki
--      message = '' dan scope = 'all_opted_in'. Sarankan untuk membuat
--      kampanye baru melalui UI broadcast yang diperbarui.
-- ============================================================================
