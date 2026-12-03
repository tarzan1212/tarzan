import { createClient } from "jsr:@supabase/supabase-js@2";
import { answerSlots, place } from "./balance.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const HARD_CAP = 100; // 사용자 설정과 관계없이 하루 최대 생성 수
const MODEL = "claude-sonnet-5-5";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST만 지원해요." }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") || "", { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
    const { data: ud, error: ue } = await userClient.auth.getUser();
    if (ue || !ud || !ud.user) return json({ error: "로그인이 필요해요." }, 401);
    const user = ud.user;

    const body = await req.json();
    const count = [4, 8, 12].includes(body.count) ? body.count : 4;
    const difficulty = Math.min(5, Math.max(1, parseInt(body.difficulty, 10) || 3));
    const mode = body.mode === "source" ? "source" : "topic";
    const source = mode === "source" ? String(body.source_text || "").slice(0, 12000) : "";
    if (mode === "source" && source.trim().length < 50) return json({ error: "자료가 너무 짧아요. 50자 이상 붙여 넣어 주세요." }, 400);

    // 사용자 권한(RLS)으로 역 정보 조회 → 남의 역이면 조회되지 않는다
    const { data: st, error: se } = await userClient.from("stations").select("name, lines(name, certifications(name, full_name))").eq("id", body.station_id).single();
    if (se || !st) return json({ error: "역을 찾을 수 없어요." }, 404);
    const line = st.lines || {};
    const cert = line.certifications || {};

    // 하루 한도 (서버에서만 계산)
    const day = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); // 한국 날짜
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "");
    const { data: us } = await userClient.from("user_settings").select("daily_gen_limit").maybeSingle();
    const limit = Math.min(HARD_CAP, us && us.daily_gen_limit != null ? us.daily_gen_limit : 30);
    const { data: ug } = await admin.from("gen_usage").select("used").eq("user_id", user.id).eq("day", day).maybeSingle();
    const used = ug ? ug.used : 0;
    if (used + count > limit) return json({ error: `오늘 생성 한도를 넘어요. (남은 ${Math.max(0, limit - used)}문제)`, remaining: Math.max(0, limit - used), limit }, 429);

    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) return json({ error: "AI 키가 아직 설정되지 않았어요." }, 500);

    const prompt = [
      `자격증: ${cert.full_name || cert.name || ""}`,
      `노선(과목): ${line.name || ""}`,
      `역(세부 주제): ${st.name}`,
      `난이도: 5단계 중 ${difficulty}`,
      `문제 수: ${count}`,
      mode === "source"
        ? `아래 [자료]의 내용에만 근거해서 문제를 만드세요. 자료에 없는 사실은 쓰지 마세요. evidence에는 근거가 된 자료의 문장을 짧게 그대로 옮기세요.\n\n[자료]\n${source}\n[자료 끝]`
        : `이 주제의 시험에 나올 만한 객관식 문제를 만드세요. 확실하지 않은 내용은 피하고, evidence에는 근거 개념을 한 줄로 적으세요.`,
      `각 문제는 정답 1개(correct)와 그럴듯한 오답 3개(wrong)로 구성하고, 해설(explanation)을 2문장 이내로 쓰세요.`,
      `보기 번호나 "정답은 ~번" 같은 표현은 쓰지 마세요.`,
      `JSON 배열만 출력하세요. 형식: [{"question":"","correct":"","wrong":["","",""],"explanation":"","evidence":""}]`,
    ].join("\n");

    const ar = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 4000, messages: [{ role: "user", content: prompt }] }),
    });
    if (!ar.ok) return json({ error: "AI 호출에 실패했어요. 잠시 후 다시 시도해 주세요.", detail: (await ar.text()).slice(0, 200) }, 502);
    const aj = await ar.json();
    const text = (aj.content || []).map((c) => c.text || "").join("");
    const s = text.indexOf("["), e = text.lastIndexOf("]");
    if (s < 0 || e < 0) return json({ error: "AI 응답을 해석하지 못했어요. 다시 시도해 주세요." }, 502);
    let items;
    try { items = JSON.parse(text.slice(s, e + 1)); } catch (_) { return json({ error: "AI 응답을 해석하지 못했어요. 다시 시도해 주세요." }, 502); }

    const valid = (Array.isArray(items) ? items : []).filter((x) => x && typeof x.question === "string" && typeof x.correct === "string" && Array.isArray(x.wrong) && x.wrong.length >= 3 && x.wrong.every((w) => typeof w === "string")).slice(0, count);
    if (!valid.length) return json({ error: "쓸 수 있는 문제가 없었어요. 다시 시도해 주세요." }, 502);
    const slots = answerSlots(valid.length);
    const drafts = valid.map((x, i) => {
      const p = place(x.correct, x.wrong, slots[i]);
      return { body: x.question.trim(), options: p.options.map((o) => String(o).trim()), answer: p.answer, explanation: String(x.explanation || "").trim(), evidence: String(x.evidence || "").trim(), difficulty };
    });

    const { error: ie } = await admin.from("gen_usage").upsert({ user_id: user.id, day, used: used + drafts.length }, { onConflict: "user_id,day" });
    if (ie) return json({ error: "사용량을 기록하지 못했어요." }, 500);
    return json({ drafts, remaining: Math.max(0, limit - used - drafts.length), limit });
  } catch (err) {
    return json({ error: "서버 오류가 났어요." }, 500);
  }
});
