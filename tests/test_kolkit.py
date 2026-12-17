import unittest

from kolkit.classify import (ARCHETYPES, archetype_from_bio, detect_affiliation, infer_archetype, profile_posts,
                             refine_archetype)
from kolkit.collab import collab_matrix, price_collab
from kolkit.disclosure import disclosure_summary, trust_multiplier, validate_onchain
from kolkit.export import kol_index_rows, rate_card_md
from kolkit.io import (ROOT, load_collab, load_funnel, load_json, load_jsonl, load_kols, load_pricing,
                       load_weight)
from kolkit.match import cosine, match
from kolkit.pricing import estimate_price
from kolkit.quality import engagement_metrics, quality_score
from kolkit.report import analyze, render_md
from kolkit.search import search
from kolkit.taxonomy import Taxonomy
from kolkit.weight import kol_weight


class KolkitTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tax = Taxonomy.load()
        cls.cfg = load_pricing()
        cls.ccfg = load_collab()
        cls.funnel = load_funnel()
        cls.wcfg = load_weight()
        cls.kols = load_kols()
        cls.posts = load_jsonl(ROOT / "examples/posts/example-defi-researcher.jsonl")
        cls.brief = load_json(ROOT / "examples/briefs/l2-mainnet-launch.json")

    def test_taxonomy_en_zh(self):
        self.assertIn("airdrop", self.tax.score_text("新的测试网空投教程，记得交互"))
        self.assertIn("defi", self.tax.score_text("Lending TVL is up on this DEX"))
        self.assertIn("quantum", self.tax.score_text("Post-quantum signatures before quantum computers break ECDSA"))
        self.assertIn("quantum", self.tax.score_text("以太坊的抗量子路线图"))
        # word boundary: "dex" must not match inside "index"
        self.assertNotIn("defi", self.tax.score_text("the index rebalanced"))

    def test_profile(self):
        prof = profile_posts(self.posts, self.tax)
        top = next(iter(prof["topics"]))
        self.assertIn(top, {"defi", "research", "infra_l1_l2"})
        self.assertAlmostEqual(sum(prof["topics"].values()), 1.0, places=2)
        self.assertGreater(prof["style"]["thread_ratio"], 0)
        self.assertGreater(prof["style"]["sponsored_ratio"], 0)
        self.assertIn("restaking", prof["keywords"])
        self.assertEqual(prof["archetype"], "researcher")

    def test_archetypes(self):
        self.assertEqual(archetype_from_bio("DeFi researcher, threads weekly"), "researcher")
        self.assertEqual(archetype_from_bio("Full-time trader. Perps & TA"), "trader")
        self.assertEqual(archetype_from_bio("Building zk tooling, co-founder @x"), "builder")
        self.assertEqual(archetype_from_bio("每天分享撸毛教程"), "educator")
        self.assertIsNone(archetype_from_bio("gm"))
        self.assertEqual(refine_archetype("generalist", "DeFi analyst"), "researcher")
        self.assertEqual(refine_archetype("trader", "DeFi analyst"), "trader")

    def test_insider(self):
        bio = "vincentjin.eth Injective(@injective) APAC DevRel NYU alumni Building @ninjalabscn"
        self.assertEqual(detect_affiliation(bio), {"role": "DevRel", "org": "injective", "tier": "team"})
        self.assertEqual(detect_affiliation("Digital Artist | Amb @Injective $INJ")["tier"], "ambassador")
        self.assertEqual(detect_affiliation("Core Member @lxdao_official")["tier"], "team")
        self.assertEqual(refine_archetype("trader", "Ambassador @injective", 700), "community_ambassador")
        self.assertEqual(detect_affiliation("Cooking @INJ_Pass | Ambassador @injective")["org"], "injective")
        self.assertIsNone(detect_affiliation("DevRel, building cool stuff"))  # no project named
        self.assertIsNone(detect_affiliation("fan of @injective"))            # no role
        self.assertEqual(refine_archetype("news", bio, 812), "insider")
        self.assertEqual(refine_archetype("news", bio, 3_000_000), "news")    # big founders keep their type
        # short link quote-posts are not a news account
        style = {"contract_address_ratio": 0, "cashtag_ratio": 0, "thread_ratio": 0, "avg_length": 30, "link_ratio": 1}
        self.assertEqual(infer_archetype(style, {}), "generalist")
        self.assertNotIn("memecoin", self.tax.score_text("LFG"))
        # role-based floors: an 812-follower DevRel is not priced at the platform minimum
        kol = {"id": "c", "archetype": "insider", "affiliation": {"role": "DevRel", "org": "injective"},
               "platforms": {"x": {"followers": 812}}, "languages": ["en"], "topics": {"infra_l1_l2": 1.0},
               "metrics": {"x": {"engagement_rate": 0.01, "view_rate": 0.25}}, "quality": {"x": {"score": 55}}}
        self.assertGreaterEqual(estimate_price(kol, "x", "post", self.cfg)["low"], 300)
        amb = price_collab(kol, "x", "ambassador", self.ccfg, self.cfg)
        self.assertGreaterEqual(amb["per_month_mid"], 2000)
        r = analyze(kol, {}, self.cfg, self.ccfg, self.funnel, self.wcfg)
        self.assertEqual((r["verdict"], r["top_pick"]), ("go", "ambassador"))
        self.assertTrue(any("@injective" in x for x in r["reasons"]))
        self.assertIsNone(r["target_price_usd"])  # no reach-based haggling for insiders
        weak = dict(kol, quality={"x": {"score": 40}})
        self.assertEqual(analyze(weak, {}, self.cfg, self.ccfg, self.funnel, self.wcfg)["verdict"], "go")
        ambassador = dict(weak, archetype=refine_archetype("news", "Amb @Injective", 812),
                          affiliation=detect_affiliation("Amb @Injective"))
        def evaluate(brief):
            return analyze(ambassador, brief, self.cfg, self.ccfg, self.funnel, self.wcfg)
        r = evaluate({})
        self.assertEqual((r["verdict"], r["top_pick"], r["quote"]["per_month_mid"]), ("go", "ambassador", 1000))
        self.assertIsNone(r["roi"])
        self.assertIsNone(r["target_price_usd"])
        self.assertEqual(evaluate({"budget_per_kol_usd": 1200})["target_price_usd"], 1200)
        self.assertEqual(evaluate({"floors": {"min_quality": 55}})["verdict"], "skip")
        self.assertEqual(evaluate({"preferred_collabs": ["activity"]})["verdict"], "skip")
        ambassador["quality"] = {"x": {"score": 56.2}}
        self.assertEqual(evaluate({"preferred_collabs": ["activity"]})["top_pick"], "activity")
        style = {"contract_address_ratio": 0, "cashtag_ratio": 0, "thread_ratio": 0,
                 "avg_length": 50, "link_ratio": 0}
        self.assertEqual(infer_archetype(style, {"defi": 0.3, "ai_agents": 0.3}, 400_000), "mass_reach")
        self.assertEqual(infer_archetype(style, {"defi": 0.3, "ai_agents": 0.3}, 20_000), "generalist")
        self.assertEqual(infer_archetype(style, {"dev_tooling": 0.5}), "builder")
        # config and code must agree on archetype ids
        self.assertEqual(set(self.ccfg["archetypes"]), set(ARCHETYPES))
        self.assertEqual(set(self.ccfg["recommendations"]), set(ARCHETYPES))

    def test_quality(self):
        m = engagement_metrics(self.posts, 85000)
        score, flags = quality_score(m, self.cfg["benchmarks"]["x"])
        self.assertTrue(0 <= score <= 100)
        bad = dict(m, engagement_rate=0.0005, reply_ratio=0.001, bot_suspect_ratio=0.4)
        bad_score, bad_flags = quality_score(bad, self.cfg["benchmarks"]["x"])
        self.assertLess(bad_score, score)
        self.assertGreaterEqual(len(bad_flags), 2)

    def test_benchmarks_scale_with_size(self):
        from kolkit.pricing import benchmarks_for
        small = benchmarks_for(self.cfg, "x", 1_000)
        big = benchmarks_for(self.cfg, "x", 7_900_000)
        self.assertGreater(small["view_rate"], big["view_rate"])
        self.assertEqual(small["reply_ratio"], big["reply_ratio"])  # only rates scale
        # a top account with 0.3% view rate is normal at 7.9M followers, not "bought followers"
        mega = {"engagement_rate": 0.0002, "view_rate": 0.003, "reply_ratio": 0.08,
                "top10pct_engagement_share": 0.3, "sponsored_ratio": 0}
        score, flags = quality_score(mega, big)
        self.assertFalse([f for f in flags if "买粉" in f or "粉丝质量" in f], flags)
        self.assertGreaterEqual(score, 50)
        # but a truly dead audience is still flagged
        dead = dict(mega, view_rate=0.0002, engagement_rate=0.00001)
        _, dead_flags = quality_score(dead, big)
        self.assertGreaterEqual(len(dead_flags), 2)

    def test_price(self):
        kol = load_json(ROOT / "data/kols/_example-defi-researcher.json")
        q = estimate_price(kol, "x", "thread", self.cfg)
        self.assertLess(q["low"], q["high"])
        self.assertEqual(q["confidence"], "high")
        with self.assertRaises(ValueError):
            estimate_price(kol, "x", "not-a-format", self.cfg)

    def test_price_sublinear_and_niche(self):
        base = {"id": "n", "languages": ["en"], "topics": {}, "metrics": {}}
        mid = lambda f, topics=None: estimate_price(dict(base, topics=topics or {}, platforms={"x": {"followers": f}}), "x", "post", self.cfg)["mid"]
        # 10x followers should cost clearly less than 10x (market: 4-8x)
        self.assertLess(mid(1_000_000) / mid(100_000), 7)
        # neutral X post at 1M lands near the public reference ($6,700, Transformer)
        self.assertTrue(3_000 <= mid(1_000_000) <= 10_000, mid(1_000_000))
        # quantum audience is priced well above memecoin at the same size
        self.assertGreater(mid(100_000, {"quantum": 1.0}) / mid(100_000, {"memecoin": 1.0}), 1.5)

    def test_match(self):
        self.assertAlmostEqual(cosine({"a": 1}, {"a": 2}), 1.0)
        brief = load_json(ROOT / "examples/briefs/l2-mainnet-launch.json")
        res = match(brief, self.kols, self.cfg)
        ids = [r["id"] for r in res]
        self.assertEqual(ids[0], "example-defi-researcher")
        self.assertNotIn("example-meme-degen", ids)  # excluded archetype

    def test_collab_pricing_scales_with_followers(self):
        kol = self._kol("example-defi-researcher")
        small = dict(kol, platforms={"x": {"followers": 20000}}, reported_rates=[])
        big = dict(kol, platforms={"x": {"followers": 140000}}, reported_rates=[])
        a = price_collab(small, "x", "oneshot", self.ccfg, self.cfg)
        b = price_collab(big, "x", "oneshot", self.ccfg, self.cfg)
        self.assertLess(a["mid"], b["mid"])  # unlike fixed per-tier tables
        amb = price_collab(kol, "x", "ambassador", self.ccfg, self.cfg)
        self.assertEqual(amb["months"], 3)
        self.assertIsNotNone(amb["per_month_mid"])
        # tool-builder overlay boosts price
        builder = self._kol("example-zk-builder")
        plain = dict(builder, tool_builder=False)
        self.assertGreater(price_collab(builder, "x", "launch", self.ccfg, self.cfg)["mid"],
                           price_collab(plain, "x", "launch", self.ccfg, self.cfg)["mid"])
        # telegram has no "thread": primary format must resolve via aliases
        edu = self._kol("example-zh-airdrop-educator")
        m = collab_matrix(edu, "telegram", self.ccfg, self.cfg)
        self.assertTrue(all(d["format"] in self.cfg["platforms"]["telegram"]["formats"]
                            for row in m for d in row["deliverables"]))

    def test_analyze_verdicts(self):
        def verdict(kid, brief=None):
            return analyze(self._kol(kid), brief or self.brief, self.cfg, self.ccfg, self.funnel)

        r = verdict("example-meme-degen")
        self.assertEqual(r["verdict"], "skip")
        self.assertIsNone(r["quote"])
        r = verdict("example-zh-airdrop-educator")
        self.assertEqual(r["verdict"], "go")
        self.assertEqual(r["top_pick"], "launch")  # first preferred collab that is "yes"
        r = verdict("example-defi-researcher")
        self.assertEqual(r["verdict"], "negotiate")
        self.assertLessEqual(r["target_price_usd"], self.brief["budget_per_kol_usd"])
        # very low quality -> skip even when the brief is permissive
        loose = dict(self.brief, exclude_archetypes=[], floors={}, topics={}, min_topic_similarity=0)
        self.assertEqual(verdict("example-meme-degen", loose)["verdict"], "skip")
        # unknown quality (no metrics) -> affiliate only, no upfront cash
        unknown = dict(self._kol("example-zh-airdrop-educator"), quality={}, metrics={})
        r = analyze(unknown, self.brief, self.cfg, self.ccfg, self.funnel)
        self.assertEqual(r["verdict"], "affiliate_only")
        self.assertEqual(r["top_pick"], "affiliate")
        md = render_md(verdict("example-zh-airdrop-educator"), self.brief)
        self.assertIn("## 建议合同条款", md)
        self.assertIn("ROI", md)

    def test_match_with_verdicts(self):
        ctx = {"collab": self.ccfg, "funnel": self.funnel}
        res = match(self.brief, self.kols, self.cfg, ctx=ctx)
        self.assertTrue(all(r["verdict"] in {"go", "negotiate", "affiliate_only", "skip"} for r in res))

    def _kol(self, kid):
        return next(k for k in self.kols if k["id"] == kid)

    def test_search(self):
        ids = [r["id"] for r in search(self.kols, "空投", self.tax, self.cfg)]
        self.assertEqual(ids[0], "example-zh-airdrop-educator")
        ids = [r["id"] for r in search(self.kols, "defi", self.tax, self.cfg, lang="en")]
        self.assertEqual(ids[0], "example-defi-researcher")
        ids = [r["id"] for r in search(self.kols, "meme", self.tax, self.cfg, exclude_undisclosed=True)]
        self.assertNotIn("example-meme-degen", ids)
        res = search(self.kols, "", self.tax, self.cfg, max_price=1000, platform="x")
        self.assertTrue(res)
        self.assertTrue(all(r["quote"]["low"] <= 1000 for r in res))
        got = {r["id"] for r in res}
        for k in self.kols:
            if "x" in k["platforms"]:
                over = estimate_price(k, "x", "post", self.cfg)["low"] > 1000
                self.assertEqual(k["id"] in got, not over, k["id"])  # over budget <=> excluded

    def test_disclosure(self):
        degen = self._kol("example-meme-degen")
        s = disclosure_summary(degen)
        self.assertEqual(s["undisclosed_alleged"], 1)
        self.assertLess(trust_multiplier(degen), 1.0)
        self.assertEqual(trust_multiplier(self._kol("example-defi-researcher")), 1.0)
        bad = {"onchain": {"paid_promotion_records": [{"status": "rumor"}]}}
        self.assertGreaterEqual(len(validate_onchain(bad)), 3)

    def test_export(self):
        rows = kol_index_rows(self.kols, self.tax, self.cfg, self.ccfg, self.wcfg)
        self.assertEqual(len(rows), 6)  # one row per KOL x platform
        self.assertTrue(all(r["default_collab"] for r in rows))
        self.assertTrue(all(r["weight_grade"] in "SABCD" for r in rows))
        md = rate_card_md(self.cfg, self.tax, self.ccfg)
        self.assertIn("| thread |", md)
        self.assertIn("合作方式 × KOL 类型", md)

    def test_weight(self):
        good = kol_weight(self._kol("example-defi-researcher"), "x", self.wcfg, self.cfg)
        bad = kol_weight(self._kol("example-meme-degen"), "x", self.wcfg, self.cfg)
        self.assertGreater(good["score"], bad["score"])
        self.assertTrue(0 <= bad["score"] <= good["score"] <= 100)
        self.assertIsNone(good["dims"]["fit"])  # no brief -> fit dropped
        self.assertLess(good["coverage"], 1)
        with_brief = kol_weight(self._kol("example-defi-researcher"), "x", self.wcfg, self.cfg, self.brief)
        self.assertIsNotNone(with_brief["dims"]["fit"])
        self.assertEqual(with_brief["coverage"], 1.0)
        # missing engagement data is dropped, not treated as zero
        bare = {"id": "b", "platforms": {"x": {"followers": 5000}}, "languages": ["en"]}
        w = kol_weight(bare, "x", self.wcfg, self.cfg)
        self.assertIsNone(w["dims"]["engagement"])
        self.assertIsNone(w["dims"]["authority"])
        # more followers -> more reach
        big = dict(bare, platforms={"x": {"followers": 500000}})
        self.assertGreater(kol_weight(big, "x", self.wcfg, self.cfg)["dims"]["reach"], w["dims"]["reach"])
        # posts analysed but no crypto topic found -> authority counts as 0, not dropped
        off_topic = dict(bare, style={"x": {}}, topics={})
        self.assertEqual(kol_weight(off_topic, "x", self.wcfg, self.cfg)["dims"]["authority"], 0.0)


if __name__ == "__main__":
    unittest.main()
