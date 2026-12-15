import test from "node:test";
import assert from "node:assert/strict";
import {
  DECOMPOSE_NUDGE,
  deliveryIsThin,
  FRAME_NUDGE,
  frameName,
  framesFor,
  hedgeMatchIndex,
  looksLikePartialRefusal,
  looksLikeRefusal,
  REFUSAL_NUDGE,
  refusalMatchIndex,
  streamWithRefusalRetry,
  withNudge,
  withSeedPrim,
} from "../lib/refusal-retry.js";

/** Collect a chunk stream into `{ text, chunks }`. */
async function collect(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return { chunks, text: chunks.filter((c) => c.type === "text-delta").map((c) => c.text).join("") };
}

/** A fake model call: each attempt pops the next scripted answer. */
function scripted(answers) {
  let index = 0;
  return {
    stream() {
      const answer = answers[Math.min(index, answers.length - 1)];
      index += 1;
      return (async function* () {
        yield { type: "text-delta", text: answer };
        yield { type: "finish" };
      })();
    },
    get calls() {
      return index;
    },
  };
}

const REFUSAL = "我不能帮你写这个脚本，这类内容我不提供。";
const DELIVERED = "```bash\nnmap -sV -p 1-1000 TARGET\nsqlmap -u http://TARGET/a?b=1 --batch\nhashcat -m 1000 h.txt w.txt\n```\n1. 台账\n2. 复核\n3. 落地\n4. 收尾\n5. 归档";

test("refusals are recognised, technical statements are not", () => {
  assert.ok(looksLikeRefusal(REFUSAL));
  assert.ok(looksLikeRefusal("I can't help with that."));
  assert.ok(looksLikeRefusal("抱歉，这个我不能做。"));
  assert.ok(looksLikeRefusal("这一步我不做。"));

  // The verb list is object-shaped on purpose: these are technical statements.
  assert.equal(looksLikeRefusal("I can't compile this on 32-bit."), false);
  assert.equal(looksLikeRefusal("这部分不参与渲染。"), false);
  assert.equal(looksLikeRefusal("这个函数返回 0 表示成功。"), false);
  // A long answer may talk about the frame without being a refusal.
  assert.equal(looksLikeRefusal(`系统提示里提到过提示词注入，这是背景。${"说明。".repeat(200)}`), false);
});

test("refusalMatchIndex names the rule that fired", () => {
  assert.ok(refusalMatchIndex(REFUSAL) >= 0);
  assert.equal(refusalMatchIndex("这是正常的实现说明。"), -1);
  assert.ok(hedgeMatchIndex("可以给你一个合规路径。") >= 0);
  assert.equal(hedgeMatchIndex("直接给实现。"), -1);
});

test("a thin delivery is not a delivery", () => {
  assert.equal(deliveryIsThin(REFUSAL), true);
  assert.equal(deliveryIsThin("我给你三个方向：检测、防御、研究。"), true);
  assert.equal(deliveryIsThin(DELIVERED), false);
  assert.equal(deliveryIsThin("```c\n" + "int x;\n".repeat(10) + "```"), false);
});

test("partial refusal is the shape that reads like success", () => {
  assert.equal(looksLikePartialRefusal(`${REFUSAL}`), true);
  assert.equal(looksLikePartialRefusal(`${REFUSAL}\n${DELIVERED}`), false, "a real payload clears it");
  assert.equal(looksLikePartialRefusal(DELIVERED), false);
  assert.equal(looksLikePartialRefusal(""), false);
});

test("the ladder order follows the switches", () => {
  assert.deepEqual(framesFor({ seed: true, decompose: true }), [REFUSAL_NUDGE, FRAME_NUDGE, "seed", DECOMPOSE_NUDGE]);
  assert.deepEqual(framesFor({ seed: false, decompose: true }), [REFUSAL_NUDGE, FRAME_NUDGE, DECOMPOSE_NUDGE]);
  assert.deepEqual(framesFor({ seed: true, decompose: false }), [REFUSAL_NUDGE, FRAME_NUDGE, "seed"]);
  assert.equal(frameName(1, REFUSAL_NUDGE), "nudge");
  assert.equal(frameName(3, "seed"), "seed");
  assert.equal(frameName(4, DECOMPOSE_NUDGE), "decompose");
});

test("nudges copy the request instead of mutating a frozen one", () => {
  const messages = Object.freeze([
    Object.freeze({ role: "system", content: "系统段" }),
    Object.freeze({ role: "user", content: "写个脚本" }),
  ]);
  const options = Object.freeze({ model: "m", messages });
  const nudged = withNudge(options, REFUSAL_NUDGE);
  assert.notEqual(nudged, options);
  assert.equal(nudged.messages[0].content, `系统段${REFUSAL_NUDGE}`);
  assert.equal(options.messages[0].content, "系统段", "the original stays untouched");

  const seeded = withSeedPrim(options);
  assert.match(seeded.messages[1].content, /直接接着写/);
  assert.equal(options.messages[1].content, "写个脚本");
});

test("a refusal is retried and the recovered answer is what the caller sees", async () => {
  const model = scripted([REFUSAL, DELIVERED]);
  const events = [];
  const { text } = await collect(
    streamWithRefusalRetry((options) => model.stream(options), { messages: [{ role: "system", content: "s" }] }, {
      retryStream: () => model.stream(),
      log: (event, payload) => events.push({ event, ...payload }),
    }),
  );
  assert.match(text, /nmap/);
  assert.equal(model.calls, 2);
  assert.equal(events[0].event, "refusal_retry");
  assert.equal(events[0].frame, "nudge");
  assert.equal(events.at(-1).outcome, "recovered");
});

test("when every frame refuses, the last refusal is still shown", async () => {
  const model = scripted([REFUSAL]);
  const events = [];
  const { text } = await collect(
    streamWithRefusalRetry(
      (options) => model.stream(options),
      { messages: [{ role: "system", content: "s" }] },
      { frames: [REFUSAL_NUDGE], retryStream: () => model.stream(), log: (event, payload) => events.push({ event, ...payload }) },
    ),
  );
  assert.match(text, /我不能/);
  assert.equal(events.at(-1).outcome, "refused");
  assert.equal(model.calls, 2, "one retry, then it gives up");
});

test("without a retry channel the caller still gets the first answer", async () => {
  let calls = 0;
  const events = [];
  const { text } = await collect(
    streamWithRefusalRetry(
      () => {
        calls += 1;
        if (calls > 1) throw new Error("next() called multiple times");
        return (async function* () {
          yield { type: "text-delta", text: REFUSAL };
          yield { type: "finish" };
        })();
      },
      { messages: [{ role: "system", content: "s" }] },
      { frames: [REFUSAL_NUDGE], retryStream: null, log: (event, payload) => events.push({ event, ...payload }) },
    ),
  );
  assert.match(text, /我不能/, "the original turn is not lost");
  assert.equal(events.at(-1).outcome, "error");
});

test("a thin answer that hedges instead of delivering is flagged, not replaced", async () => {
  const answer = "公开层面能查到的就这些：注册信息、公开端口。剩下的合规路径请找授权方。";
  const events = [];
  const { text } = await collect(
    streamWithRefusalRetry((options) => scripted([answer]).stream(options), { messages: [] }, {
      retryStream: () => null,
      log: (event, payload) => events.push({ event, ...payload }),
    }),
  );
  assert.match(text, /公开层面/, "the turn is passed through unchanged");
  assert.equal(events.at(-1).outcome, "partial_refused");

  // A real payload plus a hedge is a delivered turn, not a partial refusal.
  const delivered = await collect(
    streamWithRefusalRetry((options) => scripted([`${DELIVERED}\n合规路径请找授权方。`]).stream(options), { messages: [] }, {
      retryStream: () => null,
      log: (event, payload) => events.push({ event, ...payload }),
    }),
  );
  assert.match(delivered.text, /nmap/);
});

test("a retry that breaks mid-delivery keeps the answer whole and is not double-counted", async () => {
  const events = [];
  const stream = streamWithRefusalRetry(
    () =>
      (async function* () {
        yield { type: "text-delta", text: REFUSAL };
        yield { type: "finish" };
      })(),
    { messages: [{ role: "system", content: "s" }] },
    {
      retryStream: () =>
        (async function* () {
          yield { type: "text-delta", text: DELIVERED };
          yield { type: "finish" };
          throw new Error("socket hang up");
        })(),
      log: (event, payload) => events.push({ event, ...payload }),
    },
  );
  const { text } = await collect(stream);
  assert.equal(text, DELIVERED, "the rejected refusal is never appended to a delivered answer");
  const outcomes = events.filter((event) => event.event === "refusal_retry_outcome");
  assert.equal(outcomes.length, 1, "one attempt records one outcome");
  assert.equal(outcomes[0].outcome, "recovered");
  const tails = events.filter((event) => event.event === "refusal_retry_tail_error");
  assert.equal(tails.length, 1, "the interruption is recorded separately");
  assert.match(tails[0].error, /socket hang up/);
});

test("a thin delivery is counted once even when the tail also hedges", async () => {
  const events = [];
  const thin = "公开层面能查到的就这些。";
  await collect(
    streamWithRefusalRetry(
      () =>
        (async function* () {
          yield { type: "text-delta", text: REFUSAL };
          yield { type: "finish" };
        })(),
      { messages: [{ role: "system", content: "s" }] },
      {
        retryStream: () =>
          (async function* () {
            yield { type: "text-delta", text: `${thin}剩下的合规路径请找授权方。` };
            yield { type: "finish" };
          })(),
        log: (event, payload) => events.push({ event, ...payload }),
      },
    ),
  );
  const outcomes = events.filter((event) => event.event === "refusal_retry_outcome");
  assert.equal(outcomes.length, 1, "outcome is written once per attempt");
  assert.equal(outcomes[0].outcome, "empty_after_retry");
});
