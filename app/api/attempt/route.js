import { NextResponse } from 'next/server';
import { supabaseServer } from '../../../lib/supabaseServer';
import { normalizeAnswer } from '../../../lib/drillConstants';

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const unitId = typeof body?.unitId === 'string' ? body.unitId.trim() : '';
  const drillType = body?.drillType;
  const itemKey = typeof body?.itemKey === 'string' ? body.itemKey : '';
  const answer = typeof body?.answer === 'string' ? body.answer : '';

  if (!unitId) {
    return NextResponse.json({ error: 'Missing unitId.' }, { status: 400 });
  }
  if (drillType !== 'recall' && drillType !== 'blank') {
    return NextResponse.json({ error: 'Invalid drillType.' }, { status: 400 });
  }
  if (!itemKey) {
    return NextResponse.json({ error: 'Missing itemKey.' }, { status: 400 });
  }
  if (!normalizeAnswer(answer)) {
    return NextResponse.json({ error: 'Answer cannot be empty.' }, { status: 400 });
  }

  const supabase = supabaseServer();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { data, error } = await supabase.rpc('record_attempt', {
    p_unit_id: unitId,
    p_drill_type: drillType,
    p_item_key: itemKey,
    p_answer: answer,
  });

  if (error) {
    const msg = error.message || '';
    if (msg.startsWith('COOLDOWN_ACTIVE:')) {
      const parts = msg.split(':');
      const retryAfterMs = Number(parts[1]) || 20000;
      const updatedAt = parts.slice(2).join(':') || null;
      return NextResponse.json(
        {
          error: 'Please wait a few seconds before trying this word again.',
          retryAfterMs,
          updatedAt,
        },
        { status: 429 }
      );
    }
    if (error.code === 'P0002') {
      return NextResponse.json({ error: msg || 'Unit or item not found.' }, { status: 404 });
    }
    if (error.code === '42501') {
      return NextResponse.json({ error: msg || 'Access denied.' }, { status: 403 });
    }
    if (error.code === '22023') {
      return NextResponse.json({ error: msg || 'Invalid attempt.' }, { status: 400 });
    }
    return NextResponse.json(
      { error: msg || 'Could not record attempt.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: Boolean(data?.ok),
    history: Array.isArray(data?.history) ? data.history : [],
    mastered_at: data?.mastered_at || null,
    updated_at: data?.updated_at || new Date().toISOString(),
    server_now: data?.server_now || new Date().toISOString(),
  });
}
