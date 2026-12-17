import unittest

from kolkit.classify import profile_posts
from kolkit.disclosure import disclosure_summary, trust_multiplier, validate_onchain
from kolkit.export import kol_index_rows, rate_card_md
from kolkit.io import ROOT, load_json, load_jsonl, load_kols, load_pricing
from kolkit.match import cosine, match
from kolkit.pricing import estimate_price
from kolkit.quality import engagement_metrics, quality_score
from kolkit.search import search
from kolkit.taxonomy import Taxonomy


class KolkitTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tax = Taxonomy.load()
        cls.cfg = load_pricing()
        cls.kols = load_kols()
        cls.posts = load_jsonl(ROOT / "examples/posts/example-defi-researcher.jsonl")

    def test_taxonomy_en_zh(self):
        self.assertIn("airdrop", self.tax.score_text("新的测试网空投教程，记得交互"))
        self.assertIn("defi", self.tax.score_text("Lending TVL is up on this DEX"))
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

    def test_quality(self):
        m = engagement_metrics(self.posts, 85000)
        score, flags = quality_score(m, self.cfg["benchmarks"]["x"])
        self.assertTrue(0 <= score <= 100)
        bad = dict(m, engagement_rate=0.0005, reply_ratio=0.001, bot_suspect_ratio=0.4)
        bad_score, bad_flags = quality_score(bad, self.cfg["benchmarks"]["x"])
        self.assertLess(bad_score, score)
        self.assertGreaterEqual(len(bad_flags), 2)

    def test_price(self):
        kol = load_json(ROOT / "data/kols/_example-defi-researcher.json")
        q = estimate_price(kol, "x", "thread", self.cfg)
        self.assertLess(q["low"], q["high"])
        self.assertEqual(q["confidence"], "high")
        with self.assertRaises(ValueError):
            estimate_price(kol, "x", "not-a-format", self.cfg)

    def test_match(self):
        self.assertAlmostEqual(cosine({"a": 1}, {"a": 2}), 1.0)
        brief = load_json(ROOT / "examples/briefs/l2-mainnet-launch.json")
        res = match(brief, self.kols, self.cfg)
        ids = [r["id"] for r in res]
        self.assertEqual(ids[0], "example-defi-researcher")
        self.assertNotIn("example-meme-degen", ids)  # excluded archetype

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
        self.assertNotIn("example-defi-researcher", [r["id"] for r in res])

    def test_disclosure(self):
        degen = self._kol("example-meme-degen")
        s = disclosure_summary(degen)
        self.assertEqual(s["undisclosed_alleged"], 1)
        self.assertLess(trust_multiplier(degen), 1.0)
        self.assertEqual(trust_multiplier(self._kol("example-defi-researcher")), 1.0)
        bad = {"onchain": {"paid_promotion_records": [{"status": "rumor"}]}}
        self.assertGreaterEqual(len(validate_onchain(bad)), 3)

    def test_export(self):
        rows = kol_index_rows(self.kols, self.tax, self.cfg)
        self.assertEqual(len(rows), 5)  # one row per KOL x platform
        md = rate_card_md(self.cfg, self.tax)
        self.assertIn("| thread |", md)


if __name__ == "__main__":
    unittest.main()
