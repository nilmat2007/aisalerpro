import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { supabase as supabaseAdmin } from '@/lib/supabase';
import { generatePromptPayPayload, PROMPTPAY_ID } from '@/lib/promptpay';
import { ALL_IN_ONE_SLUG } from '@/lib/course-bundle';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  props: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug: rawSlug } = await props.params;
    const slug = rawSlug === '-799-ai-' ? ALL_IN_ONE_SLUG : rawSlug;

    let { data: tool } = await supabaseAdmin
      .from('tools')
      .select('id, slug, price, is_active, is_coming_soon')
      .eq('slug', slug)
      .maybeSingle();

    if (!tool && slug === ALL_IN_ONE_SLUG) {
      const { data: fallbackBundle } = await supabaseAdmin
        .from('tools')
        .select('id, slug, price, is_active, is_coming_soon')
        .eq('id', '422e791a-a8f5-4821-9ae2-097adfcfa4d5')
        .maybeSingle();
      if (fallbackBundle) tool = fallbackBundle;
    }

    if (
      !tool ||
      !tool.is_active ||
      (tool.is_coming_soon &&
        tool.slug !== 'tiktok-ai-affiliate' &&
        tool.slug !== ALL_IN_ONE_SLUG)
    ) {
      return NextResponse.json({ error: 'Tool not found' }, { status: 404 });
    }

    // Always compute the PromptPay amount strictly from the DB price (zero client tampering)
    const numericPrice =
      parseFloat(String(tool.price || '0').replace(/[^0-9.]/g, '')) || 0;
    const payload = generatePromptPayPayload(
      PROMPTPAY_ID,
      numericPrice > 0 ? numericPrice : undefined
    );

    const pngBuffer = await QRCode.toBuffer(payload, {
      type: 'png',
      width: 520,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0A2246',
        light: '#FFFFFF',
      },
    });

    return new NextResponse(new Uint8Array(pngBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'no-store, max-age=0',
        'Content-Disposition': `inline; filename="PromptPay_${numericPrice || 'QR'}_PUPPAP_AI.png"`,
      },
    });
  } catch (err) {
    console.error('[api/checkout/qr] Failed to render QR PNG:', err);
    return NextResponse.json({ error: 'QR generation failed' }, { status: 500 });
  }
}
