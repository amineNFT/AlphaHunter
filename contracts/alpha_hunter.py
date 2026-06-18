# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
"""Alpha Hunter — AI news intelligence on GenLayer Optimistic Democracy.

Each submitted story is independently scored by validators across six subjective
dimensions. The consensus-critical verdict is a small, comparable structure:

    direction   -> "bullish" | "bearish" | "neutral"   (exact agreement)
    alphaScore  -> 0..100                               (agreement within tolerance)

The leader fetches the article text, the LLM judges it, and every validator
re-runs the same task and must agree on the verdict before the story settles
into the public feed.
"""

from genlayer import *

from dataclasses import dataclass

import json


# --- Error taxonomy (validators compare the CLASS, not the raw message) ---------
ERROR_EXPECTED = "[EXPECTED]"   # business logic — exact match
ERROR_EXTERNAL = "[EXTERNAL]"   # external 4xx — exact match
ERROR_TRANSIENT = "[TRANSIENT]"  # network / 5xx — agree if both transient
ERROR_LLM = "[LLM_ERROR]"       # LLM misbehavior — always disagree, force rotation

# Dimensions scored on a 0..100 scale.
_SCORE_KEYS = ("importance", "novelty", "credibility", "marketImpact", "hype")
_DIRECTIONS = ("bullish", "bearish", "neutral")

# Consensus tolerance: validators may differ by this much on alphaScore.
_ALPHA_TOLERANCE = 22


@allow_storage
@dataclass
class Story:
    story_id: str
    headline: str
    source: str
    url: str
    verdict: str       # canonical JSON verdict (see _normalize_verdict)
    analyst: Address
    created_at: str


class AlphaHunter(gl.Contract):
    # --- storage (typed, persisted on-chain) ---
    owner: Address
    stories: TreeMap[str, Story]
    feed_order: DynArray[str]
    total_analyzed: u256

    def __init__(self) -> None:
        self.owner = gl.message.sender_address
        self.total_analyzed = u256(0)

    # ----------------------------------------------------------------- reads ---
    @gl.public.view
    def get_story(self, story_id: str) -> str:
        if story_id not in self.stories:
            return ""
        return self._as_record(self.stories[story_id])

    @gl.public.view
    def get_feed(self, limit: int, offset: int) -> str:
        n = len(self.feed_order)
        if limit <= 0:
            limit = 25
        start = max(0, n - offset - limit)
        end = max(0, n - offset)
        out: list = []
        i = end - 1
        while i >= start:
            sid = self.feed_order[i]
            if sid in self.stories:
                out.append(json.loads(self._as_record(self.stories[sid])))
            i -= 1
        return json.dumps(out)

    @gl.public.view
    def get_stats(self) -> str:
        return json.dumps(
            {"totalAnalyzed": int(self.total_analyzed), "feedSize": len(self.feed_order)}
        )

    # ---------------------------------------------------------------- writes ---
    @gl.public.write
    def analyze(self, story_id: str, headline: str, source: str, url: str) -> None:
        story_id = story_id.strip()
        headline = headline.strip()
        if not story_id:
            raise gl.vm.UserError(f"{ERROR_EXPECTED} story_id is required")
        if not headline:
            raise gl.vm.UserError(f"{ERROR_EXPECTED} headline is required")

        verdict = self._adjudicate(headline, source, url)

        record = Story(
            story_id=story_id,
            headline=headline[:240],
            source=source[:120],
            url=url[:500],
            verdict=verdict,
            analyst=gl.message.sender_address,
            created_at=_now_iso(),
        )

        is_new = story_id not in self.stories
        self.stories[story_id] = record
        if is_new:
            self.feed_order.append(story_id)
            self.total_analyzed = u256(int(self.total_analyzed) + 1)

    # ------------------------------------------------ consensus (nondet core) ---
    def _adjudicate(self, headline: str, source: str, url: str) -> str:
        def leader_fn() -> str:
            article = _gather_article(url, headline)
            prompt = _build_prompt(headline, source, article)
            raw = gl.nondet.exec_prompt(prompt, response_format="json")
            return _normalize_verdict(raw)

        def validator_fn(leaders_res: gl.vm.Result) -> bool:
            if not isinstance(leaders_res, gl.vm.Return):
                return _handle_leader_error(leaders_res, leader_fn)

            try:
                leader = json.loads(leaders_res.calldata)
            except Exception:
                return False

            mine = json.loads(leader_fn())

            # Direction is the hard gate — validators must agree exactly.
            if leader.get("direction") != mine.get("direction"):
                return False

            # alphaScore must reproduce within tolerance.
            try:
                if abs(int(leader["alphaScore"]) - int(mine["alphaScore"])) > _ALPHA_TOLERANCE:
                    return False
            except (KeyError, ValueError, TypeError):
                return False

            return True

        return gl.vm.run_nondet_unsafe(leader_fn, validator_fn)

    # --------------------------------------------------------------- helpers ---
    def _as_record(self, s: Story) -> str:
        verdict = json.loads(s.verdict)
        return json.dumps(
            {
                "storyId": s.story_id,
                "headline": s.headline,
                "source": s.source,
                "url": s.url,
                "analyst": s.analyst.as_hex,
                "createdAt": s.created_at,
                "verdict": verdict,
            }
        )


# --------------------------------------------------------- module-level utils ---
def _now_iso() -> str:
    return gl.message.datetime.isoformat() if hasattr(gl.message, "datetime") else ""


def _gather_article(url: str, headline: str) -> str:
    """Leader + validators fetch the same source text; fall back to the headline.

    A fetch failure must not look like analytical disagreement, so transient
    problems degrade to the headline rather than raising.
    """
    url = (url or "").strip()
    if not url:
        return headline
    try:
        page = gl.nondet.web.render(url, mode="text")
        text = str(page).strip()
        if not text:
            return headline
        return text[:6000]
    except Exception:
        return headline


def _build_prompt(headline: str, source: str, article: str) -> str:
    return (
        "You are Alpha Hunter, a ruthless news-intelligence analyst. Score a news "
        "event across subjective dimensions. Do not reward hype; reward genuine "
        "long-term signal.\n\n"
        f"HEADLINE: {headline}\n"
        f"SOURCE: {source or 'unknown'}\n"
        f"ARTICLE TEXT:\n{article}\n\n"
        "Rate each dimension as an integer 0-100:\n"
        "- importance: long-term significance of the event.\n"
        "- novelty: how genuinely new this is vs recycled/known information.\n"
        "- credibility: trustworthiness given source quality and how verifiable it is.\n"
        "- marketImpact: strength of expected market reaction (magnitude only).\n"
        "- hype: how much attention/noise surrounds it relative to substance.\n"
        "Then decide direction: one of bullish, bearish, neutral.\n\n"
        'Respond with ONLY compact JSON: {"importance":0,"novelty":0,'
        '"credibility":0,"marketImpact":0,"hype":0,"direction":"neutral",'
        '"reasoning":"<one sentence>"}'
    )


def _coerce_score(obj: dict, key: str) -> int:
    raw = obj.get(key)
    if raw is None:
        raise gl.vm.UserError(f"{ERROR_LLM} missing score '{key}'")
    try:
        val = int(round(float(str(raw).strip())))
    except (ValueError, TypeError):
        raise gl.vm.UserError(f"{ERROR_LLM} non-numeric score '{key}': {raw}")
    return max(0, min(100, val))


def _normalize_verdict(raw) -> str:
    """Reduce noisy LLM output to a stable, comparable verdict string."""
    if isinstance(raw, dict):
        obj = raw
    else:
        try:
            text = str(raw)
            obj = json.loads(text[text.find("{"): text.rfind("}") + 1])
        except Exception:
            raise gl.vm.UserError(f"{ERROR_LLM} unparseable verdict")

    if not isinstance(obj, dict):
        raise gl.vm.UserError(f"{ERROR_LLM} verdict is not an object")

    scores = {k: _coerce_score(obj, k) for k in _SCORE_KEYS}

    direction = str(obj.get("direction", "neutral")).strip().lower()
    if direction not in _DIRECTIONS:
        direction = "neutral"

    reasoning = str(obj.get("reasoning", ""))[:280]

    # Deterministic alpha: signal the analyst should act on, penalized by hype.
    signal = (
        scores["importance"] * 0.34
        + scores["novelty"] * 0.26
        + scores["credibility"] * 0.22
        + scores["marketImpact"] * 0.18
    )
    hype_penalty = max(0, scores["hype"] - signal) * 0.30
    alpha = int(round(max(0.0, min(100.0, signal - hype_penalty))))

    verdict = {
        "importance": scores["importance"],
        "novelty": scores["novelty"],
        "credibility": scores["credibility"],
        "marketImpact": scores["marketImpact"],
        "hype": scores["hype"],
        "direction": direction,
        "alphaScore": alpha,
        "reasoning": reasoning,
    }
    return json.dumps(verdict, sort_keys=True)


def _handle_leader_error(leaders_res, leader_fn) -> bool:
    leader_msg = leaders_res.message if hasattr(leaders_res, "message") else ""
    try:
        leader_fn()
        return False  # leader errored, validator succeeded — disagree
    except gl.vm.UserError as e:
        validator_msg = e.message if hasattr(e, "message") else str(e)
        if validator_msg.startswith(ERROR_EXPECTED) or validator_msg.startswith(ERROR_EXTERNAL):
            return validator_msg == leader_msg
        if validator_msg.startswith(ERROR_TRANSIENT) and leader_msg.startswith(ERROR_TRANSIENT):
            return True
        return False
    except Exception:
        return False
