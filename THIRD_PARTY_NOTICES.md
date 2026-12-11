# Third-party notices

This repository vendors third-party agent skills. Each is MIT-licensed, and the MIT licence requires its copyright and permission notice to travel with every copy, so they are reproduced here in full.

The copies live under `.agents/skills/` and are pinned by content hash in [`skills-lock.json`](skills-lock.json) (`computedHash`; entries added from 2026-11-27 on also record the upstream `commit`). They are the only third-party skill content copied into this repository. `bun run check` fails when a source in `skills-lock.json` has no section below, or when a locked skill is missing from its source's `Copies:` list: add a new skill's `` `.agents/skills/<name>/` `` to that list, and give a new source its own `## owner/repo` section with its copyright line and licence text.

Other third-party files carry their notice beside them: the brand fonts in `packages/brand/brands/trajectonomics/assets/fonts/` (SIL OFL 1.1, with their licence files), and `apps/site/e2e/fonts/NotoSansThai.ttf` (SIL OFL 1.1, in the font's own name table).

The first-party skills in `skills/customer/` and `skills/internal/` are not copies of upstream content, and the published `@trajectonomics/skills` package ships none of the vendored skills. `skills/internal/profiles/factory.json` names `cloudflare/skills` (Apache-2.0) as an install source for other repositories, but no file of it is copied here.

## mattpocock/skills

- Source: https://github.com/mattpocock/skills
- Licence: MIT
- Copies: `.agents/skills/ask-matt/`, `.agents/skills/chief-of-staff/`, `.agents/skills/claude-handoff/`, `.agents/skills/code-review/`, `.agents/skills/codebase-design/`, `.agents/skills/diagnosing-bugs/`, `.agents/skills/domain-modeling/`, `.agents/skills/git-guardrails-claude-code/`, `.agents/skills/grill-me/`, `.agents/skills/grill-with-docs/`, `.agents/skills/grilling/`, `.agents/skills/handoff/`, `.agents/skills/implement/`, `.agents/skills/implement-spec/`, `.agents/skills/improve-codebase-architecture/`, `.agents/skills/loop-me/`, `.agents/skills/migrate-to-shoehorn/`, `.agents/skills/pr/`, `.agents/skills/prototype/`, `.agents/skills/research/`, `.agents/skills/retro/`, `.agents/skills/scaffold-exercises/`, `.agents/skills/setup-matt-pocock-skills/`, `.agents/skills/setup-pre-commit/`, `.agents/skills/setup-ts-deep-modules/`, `.agents/skills/tdd/`, `.agents/skills/teach/`, `.agents/skills/to-questionnaire/`, `.agents/skills/to-spec/`, `.agents/skills/to-tickets/`, `.agents/skills/triage/`, `.agents/skills/wait-what/`, `.agents/skills/wayfinder/`, `.agents/skills/wizard/`, `.agents/skills/writing-beats/`, `.agents/skills/writing-for-agents/`, `.agents/skills/writing-fragments/`, `.agents/skills/writing-shape/`

```text
MIT License

Copyright (c) 2026 Matt Pocock

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## RefoundAI/lenny-skills

- Source: https://github.com/RefoundAI/lenny-skills
- Licence: MIT
- Copies: `.agents/skills/goal-setting-okrs/`

```text
MIT License

Copyright (c) 2025 Refound AI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## aref-vc/tufte-claude-skill

- Source: https://github.com/aref-vc/tufte-claude-skill
- Licence: MIT
- Copies: `.agents/skills/tufte/`

```text
MIT License

Copyright (c) 2026 tufte-claude-skill contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## ibelick/ui-skills

- Source: https://github.com/ibelick/ui-skills
- Licence: MIT
- Copies: `.agents/skills/fixing-accessibility/`

```text
MIT License

Copyright (c) 2026 Julien Thibeaut

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## cursor/plugins

- Source: https://github.com/cursor/plugins (the skills live in its `pstack/` folder)
- Licence: MIT
- Copies: `.agents/skills/create-verification-skill/`, `.agents/skills/maintain-verification-skill/`, `.agents/skills/principle-prove-it-works/`

```text
MIT License

Copyright (c) 2026 Lauren Tan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## simple-icons/simple-icons

- Source: https://github.com/simple-icons/simple-icons
- Version: 16.38.1
- Licence: CC0-1.0
- Copies: `apps/data/src/lib/plan-logos.ts` (each plan mark's path data only)

Simple Icons dedicates its marks to the public domain under CC0 1.0. The marks belong to their owners and are shown only to identify each plan.

## lobehub/lobe-icons

- Source: https://github.com/lobehub/lobe-icons
- Version: 1.107.0
- Licence: MIT
- Copies: `apps/data/src/lib/plan-logos.ts` (the Grok mark's path data only)

```text
MIT License

Copyright (c) 2023 LobeHub

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The marks belong to their owners and are shown only to identify each plan.

## Bank and wallet app icons

The icons in `apps/openjot/static/bank-icons/` are the real Google Play icon of each bank or wallet app, used only to identify the person's own accounts at that bank or wallet. Each icon is a trademark of its owner, and the icons are not covered by this repository's AGPL-3.0 licence. Their package, developer and source listing are recorded in `apps/openjot/docs/design/bank-icons/manifest.json`.

- `kbank.webp`: K PLUS, KASIKORNBANK PCL.
- `scb.webp`: SCB EASY, Siam Commercial Bank PCL.
- `ktb.webp`: Krungthai NEXT, Krungthai Bank PCL.
- `bbl.webp`: Bangkok Bank Mobile Banking, Bangkok Bank PCL
- `ttb.webp`: ttb touch, TMBThanachart Bank Public Company Limited
- `gsb.webp`: MyMo by GSB, Government Savings Bank
- `bay.webp`: krungsri, BANK OF AYUDHYA PUBLIC COMPANY LIMITED
- `truemoney.webp`: TrueMoney - Pay & Earn Coins, True Money Co. Ltd.
- `make.webp`: MAKE by KBank แอปจัดการเงิน, KASIKORNBANK PCL.
- `paotang.webp`: เป๋าตัง - Paotang, Krungthai Bank PCL.
- `cimb.webp`: CIMB THAI, CIMB Thai Bank Public Company Limited
- `uob.webp`: UOB TMRW Thailand, United Overseas Bank Limited
- `clicx.webp`: CLICX Bank - คลิกซ์แบงค์, CLICX Bank
- `kept.webp`: Kept – saving with your style, BANK OF AYUDHYA PUBLIC COMPANY LIMITED
- `dime.webp`: Dime! - เงินฝาก หุ้น กองทุน, KKP Dime
- `kkp.webp`: KKP Better, Kiatnakin Phatra Bank Public Company Limited.
- `ghb.webp`: GHB ALL GEN, Government Housing Bank
- `baac.webp`: BAAC Mobile, ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร
- `tisco.webp`: TISCO My Wealth, TISCO Bank Public Company Limited.
- `lhb.webp`: LHB You, Land And Houses Bank PCL

## Investment app icons

The icons in `apps/openjot/static/invest-icons/` are the real Google Play icon of each investment app, used only to identify the person's own accounts in that investment app. Each icon is a trademark of its owner, and the icons are not covered by this repository's AGPL-3.0 licence. Their package, developer and source listing are recorded in `apps/openjot/docs/design/invest-icons/manifest.json`.

- `bitkub.webp`: Bitkub : Buy Bitcoin & Crypto, Bitkub Online Co., Ltd.
- `innovestx.webp`: INVX Stock Fund, InnovestX
- `binanceth.webp`: Binance TH: Bitcoin and Crypto, Gulf Binance
- `webullth.webp`: Webull - Investing & Trading, Webull Technologies Pte. Ltd.
- `finnomena.webp`: Finnomena กองทุน หุ้น หุ้นกู้, Finnomena Public Company Limited
- `kmyfunds.webp`: K-My Funds, KASIKORN ASSET MANAGEMENT CO.,LTD.
- `hshgoldnow.webp`: GOLD NOW by HUA SENG HENG, HUA SENG HENG GOLDSMITH COMPANY LIMITED
- `liberator.webp`: Liberator -เทรดหุ้นไทย หุ้น US, Liberator Securities Co., Ltd.
- `orbix.webp`: orbix: Buy Bitcoin & Crypto, Orbix Trade Co., Ltd.
- `bitazza.webp`: Bitazza TH: Buy & Trade Crypto, Bitazza Company Limited
- `coinsth.webp`: Coins – Buy Bitcoin, Crypto, Coins Asia
- `kucointh.webp`: KuCoin Thailand: Buy Bitcoin, KCTH
- `zcomex.webp`: Z.com EX - Buy/Sell Bitcoin, GMO-Z.com Cryptonomics Ltd. Thailand
- `kubwallet.webp`: KUB Wallet, Bitkub Blockchain Technology
- `pi.webp`: Pi Financial เทรดหุ้นไทย-นอก, Pi Securities PCL
- `finansiahero.webp`: HeroM, Finansia Syrus Securities Public Company Limited
- `streaming.webp`: Streaming: Trade Stocks & TFEX, Settrade.Com Co., Ltd.
- `kstradeplus.webp`: KS TRADE PLUS, KASIKORNBANK PCL.
- `ksone.webp`: KS ONE, KASIKORNBANK PCL.
- `kcybertrade.webp`: K-Cyber Trade, Settrade.Com Co., Ltd.
- `yuantanavi.webp`: Yuanta Navi, Yuanta Securities (Thailand) Company Limited
- `yuantaglobal.webp`: Yuanta Global Plus, Yuanta Securities (Thailand) Company Limited
- `wealthconnex.webp`: Wealth Connex, Bualuang Securities
- `krungsristockexpert.webp`: Krungsri Stock Expert, Krungsri Securities PCL.
- `krungsrifund.webp`: iFund by Krungsri Securities, Krungsri Securities PCL.
- `maybankinvest.webp`: Maybank Invest TH, Maybank Securities (Thailand) Plc.
- `poemsth.webp`: POEMS Mobile Thailand, Phillip Securities (Thailand) PCL
- `kgipowertrade.webp`: KGI POWER TRADE, KGI Securities (Thailand) PCL.
- `kgiwealth.webp`: KGI Wealth, Settrade.Com Co., Ltd.
- `aspsmart.webp`: ASP Smart, Asia Plus Securities Company Limited
- `cgsith.webp`: CGSI, CGS International Securities (Thailand) Co., Ltd.
- `wealthme.webp`: WealthMe, Krungthai XSpring Securities Company Limited
- `thinkplus.webp`: Thanachart Think+, ttb wealth securities public company limited
- `wealthmagik.webp`: WealthMagik, WealthMagik Securities Co., Ltd.
- `ibkr.webp`: IBKR Mobile, Interactive Brokers Group
- `ibkrglobaltrader.webp`: IBKR GlobalTrader, Interactive Brokers Group
- `jittawealth.webp`: Jitta Wealth: ลงทุนอัตโนมัติ, Jitta Dot Com Co.,Ltd.
- `scbamfundclick.webp`: SCBAM Fund Click, SCB Asset Management Co.,Ltd.
- `krungsrifunds.webp`: @ccess Mobile Krungsri funds, BANK OF AYUDHYA PUBLIC COMPANY LIMITED
- `bblam.webp`: BBLAM Mobile App, BBL Asset Management Co.,Ltd.
- `bffundtrading.webp`: BF Fund Trading, BBL Asset Management Co.,Ltd.
- `principalth.webp`: Principal TH, Principal Asset Management Company Limited
- `uobam.webp`: UOBAM Invest Thailand, UOB Asset Management (Thailand) CO.,Ltd.
- `tiscofunds.webp`: TISCO My Funds, TISCO Asset Management Company Limited.
- `mfcwealth.webp`: MFC Wealth, MFC Asset Management Public Company Limited
- `ktamfunds.webp`: KTAM Smart Trade (Mutual Fund), KRUNG THAI ASSET MANAGEMENT PUBLIC COMPANY LIMITED
- `eastspring.webp`: Eastspring M Choice TH, Eastspring Asset Management (Thailand) Co.,Ltd.
- `oneam.webp`: ONEAM, One Asset Management Limited
- `lhfund.webp`: LHFund Online, LAND AND HOUSES FUND MANAGEMENT CO.,LTD.
- `orbixinvest.webp`: orbix INVEST, Orbix Trade Co., Ltd.
- `mtsgold.webp`: ออมทองxแม่ทองสุก, MTS PROMPTSERV COMPANY LIMITED
- `mtsgoldx.webp`: MTSGoldX, MTS PROMPTSERV COMPANY LIMITED
- `ausiris.webp`: Ausiris Gold Investment Trade, Ausiris
- `allgold.webp`: ALLGOLD by AURORA TRADING, ARR Gold Trading
- `ylg.webp`: YLG Gold Trade Online, YLG Bullion International
- `gold2go.webp`: GOLD2go by InterGOLD, InterGOLD
- `goldinvest.webp`: GOLD INVEST by GCAP GOLD, GCAP Co.,Ltd.
- `thongtae.webp`: ทองแท้ by Shining Gold, Shining Gold
- `dimeinvest.webp`: Dime! - เงินฝาก หุ้น กองทุน, KKP Dime

## Crypto coin logos

The coin logos in `apps/openjot/static/instrument-icons/crypto/` come from [spothq/cryptocurrency-icons](https://github.com/spothq/cryptocurrency-icons) at tag v0.18.1 (commit `1a63530be6e374711a8554f31b17e4cb92c25fa5`), released under CC0-1.0. They are used only to identify the person's own holdings; each coin's logo may still be a trademark of its project. The list is in `apps/openjot/docs/design/instrument-icons/manifest.json`.

## Instrument names

`apps/openjot/static/instruments/v1.json` lists the instrument names and symbols the add-holding form suggests. It is built by `apps/openjot/scripts/instruments.mjs`.

- Thai mutual funds: Thai SEC (Securities and Exchange Commission, Thailand), via [data.go.th](https://data.go.th/dataset/dataset_11_0002), dataset `dataset_11_0002`, under the Open Data Common licence. Attribution: "Thai SEC (Securities and Exchange Commission, Thailand), via data.go.th, dataset_11_0002, Open Data Common". The names are read from `https://dividend.sec.or.th/stat-report/MF_REGIS_TH.csv`; only registered funds are kept.
- US stocks and ETFs: the names come from the U.S. Securities and Exchange Commission's EDGAR company tickers file, `https://www.sec.gov/files/company_tickers_exchange.json`; the SEC is cited as the source. The tickers included are OpenJot's own hand-written list in `apps/openjot/scripts/instrument-lists/us-tickers.txt`, not a market operator's list.
- Crypto and gold: OpenJot's own hand-written lists (`apps/openjot/scripts/instrument-lists/crypto.txt` and the two gold entries in `scripts/instruments.mjs`).

## EFF large word list

- Source: https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt
- Copyright: Electronic Frontier Foundation; word list by Joseph Bonneau
- Licence: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
- File: `apps/openjot/src-tauri/src/sync/adapter/eff_large_wordlist.txt`, the words of the sync passphrase. The dice numbers are removed (`cut -f2`); the words are unchanged.
