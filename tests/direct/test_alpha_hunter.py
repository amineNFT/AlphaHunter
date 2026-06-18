import json

CONTRACT = "contracts/alpha_hunter.py"

# Prompt fingerprint — every analyze() prompt contains this phrase.
PROMPT_RE = r".*Rate each dimension.*"


def _llm(direct_vm, **overrides):
    payload = {
        "importance": 80,
        "novelty": 70,
        "credibility": 75,
        "marketImpact": 60,
        "hype": 20,
        "direction": "bullish",
        "reasoning": "Major protocol upgrade with verifiable on-chain impact.",
    }
    payload.update(overrides)
    direct_vm.mock_llm(PROMPT_RE, json.dumps(payload))


def test_analyze_stores_normalized_verdict(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy(CONTRACT)
    direct_vm.sender = direct_alice
    _llm(direct_vm)

    contract.analyze("story-1", "Ethereum ships major upgrade", "Reuters", "")

    record = json.loads(contract.get_story("story-1"))
    assert record["storyId"] == "story-1"
    assert record["headline"] == "Ethereum ships major upgrade"
    v = record["verdict"]
    assert v["direction"] == "bullish"
    assert v["importance"] == 80
    assert v["hype"] == 20
    assert 0 <= v["alphaScore"] <= 100
    # Low hype + high signal should yield a strong alpha score.
    assert v["alphaScore"] >= 60


def test_high_hype_low_signal_drags_alpha_down(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy(CONTRACT)
    direct_vm.sender = direct_alice
    _llm(
        direct_vm,
        importance=20,
        novelty=15,
        credibility=30,
        marketImpact=20,
        hype=95,
        direction="neutral",
    )

    contract.analyze("story-hype", "Influencer says coin will 100x", "Twitter", "")
    v = json.loads(contract.get_story("story-hype"))["verdict"]
    assert v["alphaScore"] <= 25
    assert v["direction"] == "neutral"


def test_stats_and_feed_ordering(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy(CONTRACT)
    direct_vm.sender = direct_alice
    _llm(direct_vm)

    contract.analyze("a", "First story", "SrcA", "")
    contract.analyze("b", "Second story", "SrcB", "")
    contract.analyze("c", "Third story", "SrcC", "")

    stats = json.loads(contract.get_stats())
    assert stats["totalAnalyzed"] == 3
    assert stats["feedSize"] == 3

    feed = json.loads(contract.get_feed(10, 0))
    # Newest first.
    assert [s["storyId"] for s in feed] == ["c", "b", "a"]


def test_reanalyze_updates_without_duplicating(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy(CONTRACT)
    direct_vm.sender = direct_alice
    _llm(direct_vm, direction="bullish")

    contract.analyze("dup", "Story", "Src", "")
    direct_vm.clear_mocks()
    _llm(direct_vm, direction="bearish")
    contract.analyze("dup", "Story", "Src", "")

    stats = json.loads(contract.get_stats())
    assert stats["totalAnalyzed"] == 1
    v = json.loads(contract.get_story("dup"))["verdict"]
    assert v["direction"] == "bearish"


def test_direction_is_clamped_to_known_enum(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy(CONTRACT)
    direct_vm.sender = direct_alice
    _llm(direct_vm, direction="MOON")

    contract.analyze("enum", "Weird direction", "Src", "")
    v = json.loads(contract.get_story("enum"))["verdict"]
    assert v["direction"] == "neutral"


def test_scores_are_coerced_and_clamped(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy(CONTRACT)
    direct_vm.sender = direct_alice
    # Strings, floats, and out-of-range values must normalize cleanly.
    _llm(direct_vm, importance="150", novelty="42.7", credibility=-5)

    contract.analyze("coerce", "Messy LLM output", "Src", "")
    v = json.loads(contract.get_story("coerce"))["verdict"]
    assert v["importance"] == 100   # clamped
    assert v["novelty"] == 43       # rounded
    assert v["credibility"] == 0    # clamped


def test_empty_headline_reverts(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy(CONTRACT)
    direct_vm.sender = direct_alice
    _llm(direct_vm)

    with direct_vm.expect_revert("headline is required"):
        contract.analyze("x", "   ", "Src", "")


def test_empty_story_id_reverts(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy(CONTRACT)
    direct_vm.sender = direct_alice
    _llm(direct_vm)

    with direct_vm.expect_revert("story_id is required"):
        contract.analyze("  ", "Some headline", "Src", "")


def test_missing_story_returns_empty(direct_vm, direct_deploy, direct_alice):
    contract = direct_deploy(CONTRACT)
    direct_vm.sender = direct_alice
    assert contract.get_story("nope") == ""
