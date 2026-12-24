# Economy MCQ app: the plan

UPSC-style practice questions on every topic in the book's index, arranged in Mrunal's six pillars, in an app
that looks and works like the UPSC app (`../UPSC/pyq-app`). Built in 32 short steps. Each step ends with
something you can open and use.

Written 21 December 2026. **All 32 steps are done** (steps 16 to 32 on 22 December 2026): 753 new questions, the 222 UPSC
questions and the timed tests are in the app. From 22 to 24 December 2026, 154 more questions were added on pillars 1
and 2, which makes **907**. Open `Open Economy Practice.html`. What is left is one more check of the dated facts, about
April 2027.

## What the index shows

The pillar is hidden in the chapter number: its first digit is the pillar.

| Pillar | Chapters | Topics to cover | Topics that can change | UPSC questions 2016-2026 | New questions |
|---|---|---|---|---|---|
| 1. Money, Banking, Finance, Insurance | 10-19 | 182 | 82 | 84 | 329 |
| 2. Budget, Tax, Finance Commission, GST, FRBM | 20-28 | 108 | 41 | 21 | 175 |
| 3. International Trade and BoP | 30-36 | 79 | 45 | 38 | 100 |
| 4. Sectors, GDP, Inflation, Microeconomics | 40-49 | 122 | 69 | 45 | 150 |
| 5. Infrastructure | 50-59 | 69 | 54 | 27 | 75 |
| 6. HRD and Social Sector | 60-68 | 78 | 55 | 7 | 78 |
| **Total** | **55** | **638** | **346** | **222** | **907** |

- The 32 steps wrote 753 questions (225 on pillar 1 and 125 on pillar 2). The other 154 came later: 104 on pillar 1 and
  50 on pillar 2. They follow the ideas UPSC asks, not the index, and are described under "The steps" below.
- The index has 646 numbered topics. Eight are not question material (disclaimers, "Mains Answer Writing", "What
  next?"), which leaves 638.
- The UPSC column counts only questions the UPSC app labels Economy. Step 1 read all 222 and put each in one chapter
  (`data/upsc-chapters.json`). Pillars 3, 5 and 6 are also asked under Current Affairs, Science and Polity, so their
  real share is higher.
- Twelve chapters have no UPSC question of their own: 20, 28, 52, 54, 56, 57, 58, 60, 62, 63, 65 and 68.
- The book prints chapter 40 twice (called 40A and 40B here) and prints one topic of chapter 46 as "32.17".
- Only the index is in the folder, not the book's pages. Questions will follow the index topic by topic, but the
  facts come from official and standard sources, not from the book's own text.

## The biggest risk: the book is older than the facts

Going by its index, the book stops around Budget 2025. More than half the topics (346) can change, and several already have. These were
looked up on 21 December 2026; each is confirmed on the official page in its own step.

| Index topic | Book, going by its date (pages not seen) | Now |
|---|---|---|
| 21, 24.12 Income tax | Income tax **Bill** 2025 | [Income-tax Act, 2025 in force since 1 April 2026](https://www.incometaxindia.gov.in/w/income-tax-act-2025-comes-into-force-from-1st-april-2026) |
| 21.5 Minimum Alternate Tax | 15%, with a credit | [14%, a final tax, no new credit, from 1 April 2026](https://egazette.gov.in/WriteReadData/2026/271439.pdf) |
| 21.8 Tax on buy-back of shares | Taxed as a dividend | [Taxed as capital gains, with an extra tax on promoters, from 1 April 2026](https://egazette.gov.in/WriteReadData/2026/271439.pdf) |
| 22.18, 22.19 GST compensation cess | Collected on luxury and "sin" goods | [Nil on all goods from 1 February 2026](https://taxo.online/latest-news/01-01-2026-compensation-cess-on-all-goods-specified-in-the-schedule-had-been-withdrawn-with-effect-from-1-february-2026/) |
| 22.13, 22.14 GST rates | 5, 12, 18, 28% | [5% and 18%, plus 40% on select goods, from 22 September 2025](https://www.gstcouncil.gov.in/sites/default/files/Minutes/minutes_56th_gstcm.pdf) |
| 23.4, 23.5 Finance Commission | 15th FC formula | [16th FC, 2026-31: 41% kept, "contribution to GDP" added](https://prsindia.org/policy/report-summaries/report-of-the-16th-finance-commission-for-2026-31) |
| 25.3 8th Pay Commission | Announced | [Set up on 3 November 2025, 18 months to report](https://cdnbbsr.s3waas.gov.in/s354b2b21af94108d83c2a909d5b0a6a50/uploads/2026/01/202601081237620179.pdf) |
| 27.10 Fiscal consolidation | Yearly targets for the fiscal deficit | [Debt of about 50% of GDP by 2030-31](https://www.indiabudget.gov.in/doc/frbm1.pdf) |
| 28.9 Release of money for schemes | Money sent to States in bulk | [SNA-SPARSH, paid when a claim is raised, for all centrally sponsored schemes from 1 November 2025](https://doe.gov.in/files/circulars_document/OM_dated_10062025_to_all_secys.pdf) |
| 30.4 BoP data | Quarterly | [Also monthly, from June 2026](https://rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=62935) |
| 30.10 Indian crude basket | About 79% Dubai/Oman | [New weights since March 2026: Dated Brent 65%, Dubai/Oman 35% in December 2026](https://ppac.gov.in/download.php?file=whatsnew/1796032533_ICB_Notification_30_11_2026.pdf) |
| 30.11 Gold Monetisation Scheme | Short, medium and long-term deposits | [Medium and long-term deposits closed from 26 March 2025](https://rbi.org.in/scripts/FAQView.aspx?Id=110) |
| 30.14 SEZ | Rules before 2025 | [10 ha is enough for chip and electronics SEZs, 3 June 2025](https://sezindia.gov.in/sites/default/files/sez_rules_amendments/Amendment%20rule%202006%20%20dt%2003.06.2025.pdf); one-time sales into India at lower duty, to 31 March 2027 |
| 30.17 Export schemes | Separate schemes, such as interest equalisation | [Export Promotion Mission, run by DGFT](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/feb/doc2026224799801.pdf) |
| 30.22 FDI in e-commerce | Inventory model barred | [Allowed for exports of goods made in India, Press Note 3 of 2026](https://www.dpiit.gov.in/static/uploads/2026/07/ceb0cae74fd4e83094dc6b50c3d53f92.pdf) |
| 30.27 ECB | Framework of 2019 | [New rules in force from 16 February 2026](https://www.rbi.org.in/Scripts/BS_FemaNotifications.aspx?Id=13306) |
| 32.9 FCRA | Act as amended in 2020 | [Rules amended on 22 June 2026; an amending Bill is with a Joint Committee](https://prsindia.org/billtrack/the-foreign-contribution-regulation-amendment-bill-2026) |
| 32.12 Rupee vostro accounts (SRVA) | RBI approval needed | [No approval needed, and wider uses, August 2025 to July 2026](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13581) |
| 32.15 US Fed balance sheet | Shrinking (QT) | [QT ended on 1 December 2025](https://www.federalreserve.gov/monetarypolicy/policy-normalization.htm) |
| 35.6 WTO e-commerce duty moratorium | Extended at MC13 | [Lapsed on 30 March 2026, at MC14](https://www.wto.org/english/tratop_e/ecom_e/ecom_work_programme_e.htm) |
| 35.7 WTO fisheries subsidies | Agreement waiting for acceptances | [In force 15 September 2025; India accepted on 20 July 2026](https://www.wto.org/english/news_e/news25_e/fish_15sep25_e.htm) |
| 35.10, 35.11 India's trade agreements | Signed or still under talks | [In force: EFTA on 1 October 2025](https://www.efta.int/sites/default/files/uploads/2025-10/Joint%20Communique%20-%20EFTA-India%20Trade%20and%20Economic%20Partnership%20Agreement%20enters%20into%20force-01.10.25.pdf), [UK on 15 July 2026](https://newsonair.gov.in/india-uk-comprehensive-economic-and-trade-agreement-comes-into-force-today/), Oman on 1 June 2026, [New Zealand on 20 October 2026](https://newsonair.gov.in/india-new-zealand-free-trade-agreement-finalised-comes-into-force-on-oct-20-piyush-goyal/); EU deal signed on 16 December 2026 |
| 35.14 EU carbon border tax (CBAM) | Reporting phase only | [Certificates from 1 January 2026; importers of 50 tonnes or less a year exempt](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32025R2083) |
| 36.2 SCO partners | Before 2025 | [Laos made a dialogue partner in 2025](https://eng.sectsco.org/20260306/2185663.html) |
| 36.5 OPEC | UAE a member | [UAE left OPEC and OPEC+ on 1 May 2026](https://newsonair.gov.in/uae-announces-exit-from-opec-decision-to-take-effect-from-may-1-2026/) |
| 36.6 G20 | India's summit of 2023 | [US summit at Doral, December 2026, without Brazil and South Africa; UK hosts in 2027](https://whitehouse.gov/presidential-actions/2026/12/doral-declaration) |
| 36.8, 36.9 Tech and minerals groups | Older groups | TRUST (February 2025); [India joined Pax Silica in February 2026](https://carnegieendowment.org/posts/2026/03/india-signs-the-pax-silicaa-counter-to-pax-sinica); [FORGE replaced the Minerals Security Partnership, February 2026](https://www.koreaherald.com/article/10670817) |
| 40A.6 Jal Jeevan Mission | To 2024 | [Extended to December 2028; central share ₹3.59 lakh crore](https://pib.gov.in/PressReleasePage.aspx?PRID=2237548) |
| 40A.4 Seeds | Older varieties | [Two genome-edited rice varieties, May 2025](https://pib.gov.in/PressReleasePage.aspx?PRID=2126802) |
| 40B.8 PM-KISAN | Running | [Continued from 2026-27 to 2030-31](https://pib.gov.in/PressReleasePage.aspx?PRID=2330414) |
| 40B.9 CPI | Base 2012 | [Base 2024, from 12 February 2026](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/feb/doc2026212787501.pdf) |
| 40B.11 Edible oil duty | Earlier rates | [Crude oils cut to 5% or nil from 24 September 2026; 19.25-point gap to refined kept](https://newsonair.gov.in/govt-reduces-bcd-on-crude-edible-oils-amid-rising-global-prices/) |
| 41.3 Solid waste | Rules of 2016 | [Solid Waste Management Rules, 2026, in force from 1 April 2026](https://www.newsonair.gov.in/government-notifies-solid-waste-management-rules-2026) |
| 41.5 PLI schemes | 14 schemes running | [PLI for large-scale electronics manufacturing ended on 31 March 2026; Mobile Phone Manufacturing Scheme approved on 15 July 2026](https://www.pmindia.gov.in/en/news_updates/cabinet-approves-mobile-phone-manufacturing-scheme-mpms/) |
| 41.8 Startup definition | Turnover up to ₹100 crore | [New definition of 4 February 2026: higher turnover limit, a Deep Tech category, cooperatives included](https://pib.gov.in/PressReleasePage.aspx?PRID=2224069) |
| 41.9 Semiconductors | Semicon India programme | [Semicon 2.0 approved on 15 July 2026](https://www.pmindia.gov.in/en/news_updates/cabinet-approves-semicon-2-0-government-delivers-on-its-commitment-for-a-long-term-policy-support-to-semiconductors-in-india/) |
| 41.10 Credit guarantee for startups | Cover up to ₹10 crore | [Up to ₹20 crore since May 2025; scheme revised on 14 December 2026](https://bfsi.eletsonline.com/startup-credit-guarantee-scheme-revised/) |
| 42.8 SIPP (help for startups with patents) | Running | [Ended on 31 March 2026, no extension found](https://ssrana.in/articles/the-sipp-scheme-what-its-expiry-means-for-startups/) |
| 42.4, 43.2, 45.3 Decriminalising small offences | Jan Vishwas Act, 2023 | [Jan Vishwas (Amendment of Provisions) Act, 2026](https://cdnbbsr.s3waas.gov.in/s30f46c64b74a6c964c674853a89796c8e/uploads/2026/06/202606011478834830.pdf) |
| 43.5 to 43.9 Labour laws | Codes passed, not in force | [All four Codes in force since 21 November 2025](https://pib.gov.in/PressReleasePage.aspx?PRID=2192463); [central rules notified in May 2026](https://prsindia.org/billtrack/code-on-wages-central-rules-2026) |
| 44.2 MSME limits | Limits of 2020 | [Higher limits from 1 April 2025](https://newsonair.gov.in/govt-notifies-revised-criteria-for-classifying-msmes) |
| 45.2 E-commerce rules | Rules of 2020 | [Amendment Rules of 2026 apply from 1 January 2027](https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=2308759) |
| 45.3 BIS quality control orders | More orders in force | [14 orders withdrawn in November 2025](https://www.tribuneindia.com/news/business/govt-withdraws-14-bis-quality-control-orders-a-landmark-step-for-industry-and-ease-of-doing-business/amp) |
| 46.5 NITI Aayog | Members of 2024 | [Reconstituted on 24 April 2026](https://www.niti.gov.in/sites/default/files/2026-04/Revised-Composition-of-the-National-Institution-for-Transforming-India-NITI-Aayog-24-04-26.pdf) |
| 46.9 NSO | CSO and NSSO as wings | [Old names dropped by a MoSPI order of 14 October 2024](https://mospi.gov.in/sites/default/files/iss-circular/Restructuring%20Order%2014-10-2024.pdf) |
| 47.7 PLFS | Yearly results, quarterly for towns only | [From 2025: monthly all-India figures, quarterly for rural and urban areas](https://mospi.gov.in/sites/default/files/press_release/Press_note_changes_sample_design_Final.pdf) |
| 48.17 World Bank income groups | Limits of an earlier year | [New limits from 1 July 2026](https://datahelpdesk.worldbank.org/knowledgebase/articles/906519) |
| 49.6 CPI for farm and rural labourers | Base year 1986-87 | [Base year 2019, from June 2025](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2145905) |
| 49.7 WPI | Base year 2011-12 | [Base year 2022-23, with new producer price indices, June 2026](https://pib.gov.in/PressReleasePage.aspx?PRID=2267963) |
| 49.9 Core industries index | Eight industries, base year 2011-12 | [Nine, with iron ore added; base year 2022-23, July 2026](https://eaindustry.nic.in/uploaded_files/ici/ICI_Press_Note.pdf) |
| 50.1, 50.3 Mining law (MMDR Act) | Act as amended in 2023 | [Amended in 2025, in force from 1 September 2025](https://egazette.gov.in/WriteReadData/2025/265865.pdf), and [again in 2026, on State taxes on minerals](https://prsindia.org/billtrack/the-mines-and-minerals-development-and-regulation-amendment-bill-2026) |
| 50.5 Coal | No coal exchange; eight routes for coal supply to power plants | [Coal Exchange Rules, 4 June 2026](https://pib.gov.in/PressReleasePage.aspx?PRID=2289971); [Revised SHAKTI, two windows, May 2025](https://pib.gov.in/PressReleasePage.aspx?PRID=2127408) |
| 51.10 Energy efficiency | Perform, Achieve and Trade for all large industries | [Several industries moved to carbon credit trading, December 2025](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/dec/doc20251214730501.pdf) |
| 51.11 Green credits | Rules of February 2024 | [New rules of 29 August 2025: credits after five years, no trading](https://pib.gov.in/PressReleasePage.aspx?PRID=2210100) |
| 51.12 Nuclear power | Act of 1962; no private plants | [SHANTI Act, December 2025](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/dec/doc20251219739001.pdf) |
| 51.14, 51.17 Ethanol | E20 as the goal | [E85 on sale from June 2026](https://www.outlookbusiness.com/economy-and-policy/india-launches-high-ethanol-blended-e85-for-flex-fuel-vehicles); [no sugar to be used for ethanol in 2026-27](https://thefederal.com/category/business/india-sets-zero-sugar-diversion-ethanol-2026-27-259885) |
| 51.18 Ujjwala | Subsidy on up to 12 refills a year | [First four refills, June 2026](https://pib.gov.in/PressReleasePage.aspx?PRID=2269944) |
| 51.15, 52.1 GOBARdhan | Part of the Swachh Bharat Mission | [National scheme under the Petroleum Ministry, August 2026](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/aug/doc202686946301.pdf) |
| 53.2 Ports and shipping | Ports Act of 1908 | [Indian Ports Act, 2025, from 1 April 2026](https://shipmin.gov.in/sites/default/files/Indian%20Ports%20Act%2C%202025%20shall%20come%20into%20force.pdf); [Coastal Shipping Act, 2025, from 15 March 2026](https://egazette.gov.in/WriteReadData/2026/270831.pdf) |
| 54.4 BOT highway projects | Older model agreement | [Revised in August 2026, with revenue support for low traffic](https://foxmandal.in/news/morth-revises-model-concession-agreement-for-bot-toll-projects/) |
| 54.5 Rural roads | PMGSY-III to March 2025 | [Extended to March 2028, beside PMGSY-IV](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2253247) |
| 54.6, 54.7 Electric vehicles | PM E-DRIVE to March 2026 | [To March 2028, ₹11,900 crore](https://www.autocarpro.in/news/govt-extends-pm-e-drive-subsidy-for-e2ws-till-fy28-increases-allocation-134036); [no company applied under the electric car scheme](https://heavyindustries.gov.in/sites/default/files/2026-02/lsauq_1658_0.pdf) |
| 54.9 Road accident victims | Cashless treatment as a pilot | [PM RAHAT, February 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2228172) |
| 55.5 Aviation | Aircraft Act, 1934; Rules of 1937 | Act of 2024 in force since 1 January 2025; [new Rules from 1 January 2027](https://newsonair.gov.in/govt-notifies-new-set-of-rules-governing-indias-civil-aviation-sector-replacing-colonial-era-aircraft-rules-1937/) |
| 56.2, 56.3 AMRUT, Smart Cities | Both running | [AMRUT 2.0 ends on 31 March 2027](https://www.constructionworld.in/amp/urban-infrastructure/wastewater-and-sewage-treatment/panel-urges-mohua-to-expedite-wastewater-projects/95805); the Smart Cities Mission ended on 31 March 2025 |
| 56.5 Money for cities | UIDF | [Urban Challenge Fund too, approved in February 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2227986) |
| 57.3 Panchayats | RGSA | [PM Viksit Gram Swaraj Yojana, 2026-27 to 2030-31, approved in October 2026](https://www.pmindia.gov.in/en/news_updates/cabinet-approves-pradhan-mantri-viksit-gram-swaraj-yojana-as-a-centrally-sponsored-scheme-for-2026-27-to-2030-31/) |
| 57.6 Border villages | First phase of Vibrant Villages; Border Area Development Programme | [Second phase, April 2025](https://pib.gov.in/PressReleasePage.aspx?PRID=2118730); [the older programme "in its sunset phase", March 2026](https://pib.gov.in/PressReleasePage.aspx?PRID=2245022) |
| 57.7 Disaster management | Act of 2005 | [Amended in 2025: city authorities, legal status for the High-Level Committee](https://pib.gov.in/PressReleasePage.aspx?PRID=2226438) |
| 58.6 Telecom licences | Old licence system | [Authorisations under the Act of 2023, from 23 June 2026](https://pib.gov.in/PressReleasePage.aspx?PRID=2277786) |
| 58.7 Data protection | Act of 2023, rules awaited | [Rules of November 2025, in steps up to May 2027](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) |
| 58.12 Private space launches | Sub-orbital test flight of 2022 | [First private launch into orbit, July 2026](https://www.isro.gov.in/First_private_orbital_launch_lifts_from_Sriharikota.html) |
| 59.2 NIIF | Smaller government commitment | [₹60,000 crore in all, June 2026](https://pib.gov.in/PressReleasePage.aspx?PRID=2279107) |
| 59.4 National Monetisation Pipeline | First pipeline, to 2024-25 | [Second pipeline, 2025-26 to 2029-30, about ₹16.72 lakh crore](https://www.niti.gov.in/sites/default/files/2026-02/National-Monetisation-Pipeline.pdf) |
| 59.8 Large transport projects | No single authority | [ITLA approved, October 2026](https://www.pmindia.gov.in/en/news_updates/cabinet-approves-setting-up-of-integrated-transport-logistics-authority/) |
| 60.4 Census | Date not known | [Census 2027: digital, with caste in the second phase](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2246847) |
| 60.4 Family health survey | NFHS-5 | [NFHS-6 fact sheets, 29 May 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2266600) |
| 61.4 Medicine prices | Price caps on listed medicines | [Trade margin capped on 137 cancer medicines outside the list, November 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2324743) |
| 61.7 Newborn and child care at home | Two programmes, HBNC and HBYC | [Joined in one, SSBSK, June 2026](https://pib.gov.in/PressReleasePage.aspx?PRID=2279075) |
| 61.9 HPV vaccine | Not yet a free national campaign | [Free campaign began on 28 February 2026](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/feb/doc2026228807201.pdf) |
| 61.21 Ration system | Separate schemes for transport cost and for technology | [One umbrella scheme, SARTHAK-PDS, May 2026](https://newsonair.gov.in/cabinet-approves-scheme-for-assistance-in-ration-transport-handling-income-with-automation-in-pds/) |
| 62.2 Higher education regulator | Idea in the policy of 2020 | [Bill of December 2025, still with a joint committee](https://prsindia.org/billtrack/the-viksit-bharat-shiksha-adhishthan-bill-2025) |
| 62.8 Samagra Shiksha | Approved to March 2026 | [Old rules extended for six months; a new design under discussion](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2212941) |
| 62.9 Madrasa education | State madrasa boards | [Uttarakhand closed its board, July 2026](https://scroll.in/latest/1093998/uttarakhand-abolishes-madrasa-board-brings-all-minority-institutions-under-one-authority) |
| 62.13 Exam cheating law | Act of 2024 | [Amended in 2026](https://prsindia.org/billtrack/the-public-examinations-prevention-of-unfair-means-amendment-bill-2026) |
| 63.7 ITIs and internships | Announced in the Budget of July 2024 | [PM-SETU, October 2025](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2217881); [internships open to final-year students, April 2026](https://pib.gov.in/PressReleasePage.aspx?PRID=2254498) |
| 63.8 Apprentices Act | Fines through a court | [Advisory, then warning, then civil penalty, from 22 June 2026](https://egazette.gov.in/WriteReadData/2026/273574.pdf) |
| 64.2 World Bank poverty line | $2.15 a day | [$3.00 a day, June 2025](https://www.worldbank.org/en/news/factsheet/2025/06/05/june-2025-update-to-global-poverty-lines) |
| 64.6 Lakhpati Didi | Target of 3 crore | [6 crore](https://www.pib.gov.in/PressNoteDetails.aspx?NoteId=160804&ModuleId=3) |
| 64.7 MGNREGA | 100 days | [Repealed; VB-G RAM G Act, 125 days, from 1 July 2026](https://www.newsonair.gov.in/centre-notifies-implementation-of-viksit-bharat-g-ram-g-act-from-1st-of-july/) |
| 64.8 DDU-GKY | Three months in a job counted as a placement | [Six months, under the guidelines of 1 April 2025](https://sansad.in/getFile/app/lsscommittee/Rural%20Development%20and%20Panchayati%20Raj/18_Rural_Development_and_Panchayati_Raj_40.pdf?source=app) |
| 65.2 Forest Rights Act | Act and older court orders | [Farming in a forest without living there is not enough for a claim, Supreme Court, 6 November 2026](https://www.verdictum.in/supreme-court/a-john-kennedy-v-state-of-tamil-nadu-2026-insc-1204-forest-rights-act-1625339) |
| 65.3 Groups within the Scheduled Castes | Supreme Court judgment of August 2024 | [Telangana's Act, 14 April 2025](https://www.thenewsminute.com/telangana/telangana-notifies-sc-sub-categorisation-act-on-ambedkar-jayanti) |
| 65.4 OBC creamy layer | Parents' salary taken as the test in some cases | [Parents' salary alone cannot decide it, Supreme Court, 11 March 2026](https://www.livelaw.in/pdf_upload/2026/04/18/2026-livelaw-sc-232-union-of-india-v-rohith-nathan-11-mar-2026-668390.pdf) |
| 66.5 Jobs for persons with disabilities | Some States set an upper limit on disability | [No upper limit allowed, Supreme Court, March 2026](https://www.livelaw.in/supreme-court/rpwd-doesnt-allow-state-to-impose-ceiling-to-exclude-persons-with-higher-disabilities-supreme-court-526829) |
| 66.7 Transgender persons | Act of 2019: identity by own declaration | [Amended: a medical board, from 25 May 2026](https://www.scconline.com/blog/post/2026/05/28/transgender-persons-protection-of-rights-amendment-act-2026-key-changes-india/) |
| 67.2 Human Development Index | India in the medium group | [In the high group for the first time, December 2026](https://newsonair.gov.in/india-entered-high-human-development-category-for-first-time-in-hdr-2026-undp/) |
| 67.4 Human Capital Index | Index of 2018 and 2020 | [Human Capital Index Plus, February 2026](https://datatopics.worldbank.org/world-development-indicators/release-note/feb-2026.html) |
| 68.3 India's SDG review at the UN | Reviews of 2017 and 2020 | [Third review, July 2025](https://niti.gov.in/sites/default/files/2025-08/india-voluntary-national-review.pdf) |
| 17.13 Insurance FDI | 74% | [100%, rules notified on 2 May 2026; LIC stays at 20%](https://theprint.in/economy/finance-ministry-notifies-100-pc-fdi-in-insurance-sector-amends-fema-rules/2920380/) |
| 13.11 Urban co-operative banks | No new licences since 2004 | [New licences open again, 30 November 2026](https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13772) |
| 14.6, 14.8 Insolvency law | Code before the 2026 changes | [Amendment Act, 2026](https://ibbi.gov.in/uploads/legalframwork/2026-04-07-115842-i5nsk-7ed69ef2a4d23a8b0d472cc0fcd55e79.pdf) |
| 14.11 Deposit insurance premium | One flat rate for all banks | [Lower rate for safer banks from 1 April 2026](https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=62183) |
| 18.1 EPFO | Wage ceiling ₹15,000; Scheme of 1952 | [₹25,000 from 17 September 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2310973); [new Schemes of 2026](https://newsonair.gov.in/central-govt-notifies-employees-provident-fund-scheme-2026/) |
| 18.5 NPS exit | 40% must buy an annuity | [20% for non-government subscribers](https://www.pfrda.org.in/schemes/national-pension-system/nps-for-all-citizen-models) |
| 19.9 RBI Ombudsman | Scheme of 2021 | [Scheme of 2026, from 1 July 2026](https://www.rbi.org.in/commonman/Upload/English/FAQs/PDFs/RBIOS01072026.pdf) |
| 10.17 MDR on UPI | No MDR on UPI | [0.4% announced for some merchant payments above ₹2,000; start put off, no date yet](https://theprint.in/economy/npci-defers-levy-of-mdr-on-upi-transactions-no-new-date-announced-for-implementation/3070301/) |
| 12.2 CRR | 4% | [3% after four cuts, September to November 2025](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12858) |
| 12.12 Priority sector, small finance banks | 75% | [60% from 2025-26](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12875&Mode=0) |
| 48, 49 GDP, CPI, IIP | Base years 2011-12 and 2012 | [GDP 2022-23](https://theprint.in/economy/explainer-mospi-releases-new-gdp-series-with-base-year-2022-23/2865933), CPI 2024, [IIP 2022-23](https://www.mospi.gov.in/uploads/latestReleases/latest_release_1779857844835_f8e09093-f2ef-4fb3-9890-6149d4162032_FAQ_for_new_IIP_series_with_base_year_2022-23.pdf) |
| 12.5, 12.15 Repo rate | 2024 figures | [6.00% after the December 2026 meeting](https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64116) |

Two rules follow. The question uses today's position, and the explanation says what changed since the book. A figure
that moves every few months, like the repo rate, is never the answer: the question asks how the tool works.

## How errors are kept out

Same rules as the UPSC app, where a wrong fact is worse than no question.

1. **Write.** Every fact the answer depends on carries its source: an Article, an Act and section, NCERT, or an
   official page (RBI, Budget, PIB, SEBI, MoSPI). A fact without a source is left out.
2. **Check blind.** A second AI, which has not seen the answers, answers every question first and then checks every
   fact. If it disagrees with the answer, the question is fixed and checked again, or dropped.
3. **Date.** Anything that can change is confirmed on an official page and stamped "as of" with the month.
4. **Run the script.** It rejects a question that has more than one possible key, a broken format, a guessable answer
   pattern, or wording close to a UPSC question, to the 1,357 "From the options" questions, or to another question here.
5. **Report.** After each step you get the numbers: written, accepted, fixed, dropped, and anything doubtful.

This makes errors rare. It cannot promise zero, so each question also has "Report an error" and is labelled
"AI-written, checked by a second AI, not a UPSC question".

**Question types** follow what UPSC did in its 71 Economy questions of 2023-2026. In each set of 25: 12 "which
statements are correct", 5 direct, 3 "how many are correct", 3 Statement I and II, 2 pairs.

## The app

A separate app in this folder, made from the UPSC app's own code, so the look is the same and not a copy by eye: white
page, Lexend headings, Atkinson Hyperlegible text, green buttons, progress rings, dark theme, phone width. It opens
by double-click. Your live UPSC app is not touched, and progress is saved separately from it.

| Screen | What is on it | UPSC app screen it comes from |
|---|---|---|
| Today | One thing to do next, daily ring, six pillar cards with progress | Today |
| Pillar | Chapters as cards: "Asked N times", progress bar, Practise button | Subject page |
| Practice | Judge each statement, pick, lock as Sure / Fairly sure / Guess, then explanation and sources | Practice |
| Questions | All questions, with pillar, chapter, type and status filters, and search | Questions |
| Tests | 25-question timed test per pillar and a mixed one, with UPSC marking. Questions you have not tried come first | Mocks, timed tests |
| Revise | Wrong answers and guesses return after 1, 3, 7, 21 and 60 days | Revise |
| Me | Accuracy by pillar, weak chapters, backup, theme | Me |

Each pillar gets one colour. Each chapter also lists the real UPSC questions asked from it, marked "UPSC" and
counted apart from the new ones. Sign-in, mentor pages, CSAT and Trends are left out.

## The steps

Each question step is 25 questions and takes me about 15 to 20 minutes, writing and checking included. One step per
"go". If a run stops midway, finished questions are saved and the next run continues from there.

| Step | What | Topics |
|---|---|---|
| 1 (done) | The app with all screens except Tests, and the 222 UPSC Economy questions sorted into chapters | - |

**Pillar 1: Money, Banking, Finance, Insurance**

| Step | What | Topics |
|---|---|---|
| 2 (done) | Money, UPI, cards, crypto, digital rupee. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 11 questions and the sources of 3 more | 10.3-10.27 |
| 3 (done) | Money supply; monetary policy tools. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 11 questions and the sources of 4 more | 11.1-11.7, 12.1-12.13 |
| 4 (done) | Monetary policy in practice; RBI and types of banks. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 11 questions and the sources of 2 more | 12.14-12.22, 13.1-13.12 |
| 5 (done) | NBFCs, fintech; NPAs, SARFAESI, IBC. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 12 questions and the sources of 1 more | 13.13-13.22, 14.1-14.10 |
| 6 (done) | Bad bank, PCA, Basel; debt market basics. 25 written, 25 accepted, 0 dropped (one was replaced before the check because it repeated an idea). The second AI got the same 25 answers; its points led to fixes in the text of 7 questions | 14.11-14.23, 15.2-15.8 |
| 7 (done) | Bonds; shares, exchanges, SEBI. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 11 questions | 15.9-15.15, 16.2-16.14 |
| 8 (done) | Funds, derivatives, P-notes, company law. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers, but found that one question was about a platform SEBI had closed in May 2026, so that question was replaced; its points led to fixes in the text of 11 more | 16.15-16.36 |
| 9 (done) | Insurance; EPFO, NPS, UPS. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 8 questions and the sources of 1 more | 17.2-17.14, 18.1-18.5 |
| 10 (done) | Pension schemes; financial inclusion. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 13 questions | 18.6-18.10, 19.1-19.11 |

**Pillar 2: Budget, Tax, Finance Commission, GST, FRBM**

| Step | What | Topics |
|---|---|---|
| 11 (done) | Budget process; direct taxes. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 7 questions and the sources of 2 more | 20.1-20.9, 21.2-21.15 |
| 12 (done) | Indirect taxes and GST. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 7 questions and the sources of 1 more | 22.1-22.24 |
| 13 (done) | Finance Commission; black money. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 8 questions. One of them was partly rewritten because it repeated an idea from step 11 | 23.1-23.8, 24.1-24.17 |
| 14 (done) | Subsidies, pay, disinvestment, capex; deficits. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 11 questions and the sources of 1 more | 25.1-25.5, 26.2-26.4, 27.2-27.9 |
| 15 (done) | FRBM, State finances; types of budget. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 10 questions. One question was replaced during the check because it repeated step 14 | 27.10-27.18, 28.1-28.11 |

**Pillar 3: International Trade and BoP**

| Step | What | Topics |
|---|---|---|
| 16 (done) | BoP, exports and imports, SEZ, trade policy. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 8 questions and the sources of 2 more | 30.2-30.18 |
| 17 (done) | FDI, FPI, GIFT City; forex reserves; exchange rate. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points led to fixes in the text of 7 questions and the sources of 2 more | 30.19-30.27, 31.1-31.4, 32.1-32.7 |
| 18 (done) | LRS, FCRA, currency terms; World Bank, IMF, WTO. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points and a first read-through led to fixes in the text of 8 questions and the sources of 2 more | 32.8-32.16, 34.1-34.5, 35.2-35.8 |
| 19 (done) | Trade agreements; world groupings. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points and a first read-through led to fixes in the text of 9 questions. One was a real fault: Laos's SCO status could be read two ways (n36-2) | 35.9-35.14, 36.1-36.15 |

**Pillar 4: Sectors, GDP, Inflation, Microeconomics**

| Step | What | Topics |
|---|---|---|
| 20 (done) | Farm inputs; APMC, MSP, PDS, PM-KISAN. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points and a first read-through led to fixes in the text of 10 questions and the sources of 2 more | 40A.2-40A.14, 40B.1-40B.8 |
| 21 (done) | Food inflation, dairy, fisheries; LPG reforms. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points and a first read-through led to fixes in the text of 11 questions and the sources of 1 more | 40B.9-40B.23, 41.1-41.4 |
| 22 (done) | Make in India, startups; patents and IPR. 25 written, 25 accepted, 0 dropped. The second AI got the same answer in 24; one statement on the 2016 IPR policy could be read two ways and was reworded. Its other points led to fixes in the text of 7 more questions and a link in 1 more | 41.5-41.11, 42.2-42.9, 43.2-43.4 |
| 23 (done) | Labour codes; textiles, MSME, e-commerce; planning. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points and a first read-through led to fixes in the text of 8 questions, one of them a lost minus sign (GDP fell 5.2% in 1979-80) | 43.5-43.12, 44.1-44.4, 45.2-45.4, 46.2-46.4 |
| 24 (done) | NITI Aayog, NSO; unemployment; how GDP is counted. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points and a first read-through led to fixes in the text of 11 questions | 46.5-46.10, 47.1-47.10, 48.1-48.5 |
| 25 (done) | GDP growth and income; inflation and indices. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points and a first read-through led to fixes in the text of 8 questions and a link in 1 more | 48.6-48.18, 49.1-49.11 |

**Pillar 5: Infrastructure**

| Step | What | Topics |
|---|---|---|
| 26 (done) | Mining, coal; electricity, renewables, fuels; sanitation. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; three statements that could be read two ways were reworded, and its other points led to fixes in the text of 8 more questions and a link in 1 more | 50.1-50.5, 51.2-51.18, 52.1 |
| 27 (done) | Ports, roads, EVs, railways, aviation; cities and housing. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points and a first read-through led to fixes in the text of 9 questions | 53.2, 54.2-54.11, 55.2-55.6, 56.1-56.5 |
| 28 (done) | Rural and border; telecom, IT, space; PPP and NIP. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; one statement that could be read two ways was reworded, and its other points and a first read-through led to fixes in the text of 9 more questions and in the sources of 4 others | 57.2-57.7, 58.2-58.12, 59.1-59.8 |

**Pillar 6: HRD and Social Sector**

| Step | What | Topics |
|---|---|---|
| 29 (done) | Population; health and nutrition. 27 written (it has 27 topics), 27 accepted, 0 dropped. The second AI got the same 27 answers; one statement that could be read two ways was reworded, and its other points and a first read-through led to fixes in the text of 7 more questions | 60.2-60.7, 61.2-61.22 |
| 30 (done) | Education; skilling. 25 written, 25 accepted, 0 dropped. The second AI got the same 25 answers; its points and a first read-through led to fixes in the text of 10 questions and in the facts of 1 other | 62.2-62.18, 63.1-63.8 |
| 31 (done) | Poverty; SC, ST, women, children; HDI; SDGs. 26 written (it has 26 topics), 26 accepted, 0 dropped. The second AI got the same 26 answers; one statement that was wrong under a later guideline (foster care, n66-3) and one on a point still before the Supreme Court (n65-1) were replaced, and its other points led to fixes in the text of 7 more questions and in the sources of 3 others | 64.2-64.10, 65.1-65.4, 66.2-66.7, 67.2-67.5, 68.2-68.4 |

**Finish**

| Step | What | Topics |
|---|---|---|
| 32 (done) | Timed tests: a mixed one and one for each pillar, 25 questions in 30 minutes. All 638 topics have a question. All questions were compared with each other and with the UPSC ones: one real repeat was found (n27-15 repeated n27-8) and replaced by a new question, n27-25, which passed the same two checks | - |

**After the steps, 22 December 2026:** a review of the whole app, and fixes from it. On a phone each statement is now printed once and in full, with its ✓ and ✗ beside it. Merging two devices keeps the notes, bookmarks and revision of both; a typed note is saved by itself; a corrected answer key marks the old answers again; discarding a test also undoes what it did to revision; and about ten smaller ones. Each fix has a test. Two explanations were corrected from the official texts: n62-14 (no upper limit on the loan; full interest help up to ₹4.5 lakh of income) and n66-3 (trainees of 16 or above in mines). Then the first 100 explanations, n10-1 to n14-13, were compared with their sources: no wrong fact was found, and two were made more exact, n10-13 (card details kept on file) and n10-18 (wallets that work at one company only). The second 100, n14-14 to n18-8, were compared in the same way: again no wrong fact, and four were made more exact, n16-10 (no trading halt for a move of 10 per cent after 2:30 p.m.), n17-2 (whole life plans that also pay at age 100), n18-2 (the share of the Central Government in the pension fund) and n18-3 (salary limit of ₹1 lakh). The other 553, n18-9 to n68-3, were compared the same way: every answer key was right, and twelve questions were corrected. One had a wrong fact: n34-1 (India also got a few IDA credits after it graduated in 2014). Four were out of date: n40B-9 (rice fortification paused since February 2026), n43-7 (name of the wage rules), n43-12 (Shram Suvidha 2.0) and n53-2 (new title of the Director-General). Seven were made more exact: n30-30 (exceptions for foreign companies that sell their own goods online), n32-20 (rupee settlement of non-deliverable forwards), n40B-6 (pulses bought up to 100 per cent), n40B-15 (basic duty and total duty), n42-3 (new section 4 of the Patents Act, not yet in force), n44-4 (the MSMED amendment of 2026), n51-5 (share of future losses under UDAY). All 753 have now been checked.

**More questions on pillars 1 and 2, 22 to 24 December 2026:** 150 questions on the ideas UPSC asks most, in six steps of 25.
The brief is in `PILLARS-1-2-PROMPT.md` and the list of ideas in `PILLARS-1-2-IDEAS.md`. Each step was written from opened
sources, then solved blind and checked by a second AI, and corrected from its points. No old question was changed.

| Step | What | Questions |
|---|---|---|
| A | Bonds and markets | n15-19 to n15-34, n16-42 to n16-50 |
| B | Money and monetary policy | n10-26 to n10-33, n11-10 to n11-15, n12-27 to n12-34, n14-30 to n14-32 |
| C | Banks and bad loans | n13-28 to n13-36, n14-33 to n14-44, n15-35, n19-17 to n19-19 |
| D | Companies, insurance and pensions | n14-45, n14-46, n16-51 to n16-62, n17-18 to n17-22, n18-18 to n18-20, n19-20 to n19-22 |
| E | Budget, deficits and States | n20-11 to n20-20, n23-9 to n23-12, n25-8, n26-6, n26-7, n27-26 to n27-32, n28-15 |
| F | Taxes and black money | n21-16 to n21-25, n22-26 to n22-33, n24-18 to n24-24 |
| After a check for gaps | The impossible trinity, committees on finance, sovereign credit rating, price of shares in an IPO | n12-35, n14-47, n15-36, n16-63 |

The check for gaps, on 24 December 2026, compared all UPSC questions and ideas on pillars 1 and 2 with the questions here.
It found no other idea worth adding for now. The next time to look is after Budget 2027.

Before Prelims 2027, about April, the dated facts need one more check, because Budget 2027 will change some of them.

**Pillar 1: likely to change first**

| What to look for | Questions |
|---|---|
| Corporate Laws (Amendment) Bill, 2026: it would raise the small-company limits | n16-37 |
| Securities Markets Code, 2025: not passed yet | n16-14, n16-15, n16-33 |
| EPFO: the shorter wait for withdrawal is approved but not notified | n18-1 |
| National Social Assistance Programme: new guidelines are due | n18-12, n18-13 |
| Futures in seven farm goods are stopped until 31 March 2027 | n16-33 |
| Tax rates in Budget 2027 | n16-32 |
| Corporate Laws (Amendment) Bill, 2026, listed for passing in the Winter Session: a time limit and the buy-back limit | n16-56, n16-52 |
| SEBI's review of short selling; ESG rating rules (comments open till 24 January 2027) | n16-50, n16-57 |
| India's ratings from S&P, Moody's and Fitch: an upgrade or downgrade changes statement 3 or the explanation | n15-36 |
| SEBI's review of the price band, allotment and lock-in rules for IPOs (group set up on 16 November 2026); its changes for IPOs of small companies, decided on 22 December 2026, once notified | n16-63 |
| Cheque clearing: phase 2 of fast clearing is on hold | n10-31 |
| Bank profit figure, when the Trend and Progress report for 2025-26 comes | n14-45 |
| Project Nexus going live (target 2027); final Directions on wallets (draft of April 2026) | n10-32, n10-30 |
| New rules from about April 2027: business correspondents, expected-loss provisions, leverage ratio; angel funds deadline of 31 March 2027 | n19-17, n14-34, n14-43, n16-55 |
| More of the IBC (Amendment) Act, 2026 brought into force | n14-40, n14-41 |

**Pillar 2: likely to change first**

| What to look for | Questions |
|---|---|
| Three Bills to amend the GST Acts, introduced on 21 December 2026 (arrest, prosecution limits) | n22-24 |
| Foreign assets disclosure scheme: closes on 31 December 2026 | n24-4 |
| Supreme Court, January 2027: review of the 2022 money laundering judgment | n24-3 |
| Sale of IDBI Bank: approvals by the RBI and the Competition Commission | n26-1 |
| Budget 2027: tax slabs, MAT, buy-back, TCS, STT, debt and deficit figures, SASCI terms, Gender Budget, Outcome Budget | n21-4, n21-7, n21-9, n21-12, n21-15, n26-5, n27-14, n27-25, n28-7, n28-9 |
| Petrol and diesel under GST; taxes on tobacco and pan masala | n22-25, n22-4 |
| Supreme Court: Kerala's case on borrowing; the case on "freebies" | n27-21, n27-23 |
| 8th Pay Commission: report due by May 2027 | n25-5 |
| Budget of 1 February 2027: rupee figures, Contingency Fund, three-year targets, debt of the Centre, cost sharing in centrally sponsored schemes | n20-18, n20-11, n20-16, n27-31, n28-15 |
| Electricity (Amendment) Bill (a draft in 2025); new limits for Maharatna status | n25-8, n26-7 |
| Export duties on diesel, petrol and aviation fuel: revised every fortnight, next about 1 January 2027 | n22-31 |
| Excise duty on petrol and diesel (₹11.90 and ₹7.80 a litre since 27 March 2026) | n22-30 |
| Safeguard duty on steel: 11.5% until 20 April 2027, then 11% | n22-29 |
| GST Council's next meeting: rates; refunds under the inverted duty structure | n22-32, n22-27 |
| Budget 2027: tax and GDP figures, cess, customs surcharge, tax on crypto assets, STT | n21-17, n22-33, n21-20, n22-26, n21-23, n21-25 |
| Limits and counts in tax rules: country-by-country report (₹6,400 crore), significant economic presence (₹2 crore, 3 lakh users), advance pricing agreements signed | n24-20, n24-21, n24-19 |
| Tax treaties: the Mauritius protocol is in force since 10 August 2026; other treaties may follow | n24-18 |

**Pillar 3: likely to change first**

| What to look for | Questions |
|---|---|
| RoDTEP and RoSCTL end on 31 December 2026 unless extended | n30-21 |
| SEZ one-time sales at lower duty end on 31 March 2027 | n30-19 |
| Panama Canal limits (draft cut from 27 December 2026) | n30-25 |
| Gold import duty (15% since May 2026); crude basket weights, set each month | n30-14, n30-13 |
| Draft Foreign Investment Rules, 2026 would replace the NDI Rules, 2019 | n30-26, n30-32 |
| RBI gold kept in India keeps rising | n31-3 |
| The IMF's next Article IV report on India (exchange rate class) | n32-6 |
| FCRA Amendment Bill, 2026, with a Joint Committee | n32-12 |
| LRS limit and purposes, under review by the RBI | n32-10, n32-13 |
| SAARC swap framework runs to 2027; BRICS CRA Treaty changes | n32-14, n32-15 |
| IMF 16th quota review; AIIB votes; NDB members | n34-2, n34-3 |
| WTO: e-commerce moratorium talks, the DS642 panel (report not before July 2027), fisheries talks for MC15 | n35-4, n35-6, n35-7, n35-8 |
| India-EU FTA: in force expected in 2027, after the European Parliament agrees | n35-11, n35-16 |
| CBAM: the 50-tonne limit can change each year; certificate sales start in February 2027 | n35-16 |
| CPTPP and RCEP accessions (Indonesia and others); the US role in IPEF | n35-12, n35-14, n35-15, n36-15 |
| SCO may merge observers and dialogue partners into one "partner" status | n36-1, n36-2 |
| BRICS partners may become members; China chairs BRICS in 2027 | n36-4, n36-5 |
| OPEC membership; G20 in 2027 under the UK | n36-6, n36-7, n36-13 |
| Armenia and the EAEU Treaty (a meeting in late December 2026); India-EAEU talks | n36-17 |

**Pillar 4: likely to change first**

| What to look for | Questions |
|---|---|
| Seeds Bill and Pesticides Management Bill: still drafts, not yet in Parliament | n40A-4, n40A-8 |
| Schemes approved only up to 2025-26: PM Krishi Sinchayee Yojana and its M-CADWM part, Namo Drone Didi, natural farming mission | n40A-5, n40A-6, n40A-10, n40A-11 |
| AIF lending window extended to 31 March 2027 | n40A-12 |
| PM-AASHA after 2025-26 (₹7,200 crore for 2026-27) | n40A-14, n40B-6, n40B-7 |
| Wheat stock limits; edible oil duties; Bharat brand prices | n40B-13, n40B-15, n40B-16 |
| Renewals after March 2026: PMFME (extended to September 2026), AHIDF, NMEO-Oil Palm, Rashtriya Gokul Mission | n40B-14, n40B-21, n40B-23, n40B-24 |
| Vehicle scrapping and waste rules keep being amended | n41-4 |
| New schemes: Mobile Phone Manufacturing Scheme, Semicon 2.0, Startup Fund of Funds 2.0; NITI Aayog's review of the PLI schemes | n41-7, n41-12, n41-13 |
| Credit guarantee for startups, revised on 14 December 2026; SIPP may be renewed | n41-14, n42-11 |
| Labour Codes: the order on minimum-wage criteria has not come yet | n43-7 |
| Patents for nuclear energy: the start date of the new section 4, under the SHANTI Act | n42-3 |
| MSMED (Amendment) Act, 2026: the part on delayed-payment disputes is not in force yet | n44-4 |
| Rice fortification: paused since 27 February 2026, may start again | n40B-9 |
| Cotton mission and the Integrated Programme for textiles (Budget 2026-27) | n44-1 |
| E-commerce rule changes apply from 1 January 2027 | n45-1 |
| Members of NITI Aayog and the EAC-PM; statutory status for the NSC | n46-5, n46-8, n46-11 |
| New PLFS, ASUSE and GDP figures | n47-6, n48-2 |
| GDP: figures for earlier years on the new base, and the estimates due from January 2027 | n48-9, n48-10 |
| Economic Survey 2026-27, due early in 2027 | n48-14 |
| World Bank income limits change on 1 July each year | n48-18 |
| Price and output indices with old base years, such as the CPI for industrial workers | n49-6, n49-7, n49-9, n49-10 |

**Pillar 5: likely to change first**

| What to look for | Questions |
|---|---|
| Mining law of 2026: the Centre's conditions for State taxes, and court cases by some States | n50-1 |
| Next offer of offshore mineral blocks | n50-4 |
| Draft Electricity (Amendment) Bill, 2025: still a proposal | n51-6 |
| End dates: PM Surya Ghar (31 March 2027), RDSS (31 March 2028) | n51-13, n51-4 |
| Rules under the SHANTI Act: only a draft so far | n51-12 |
| Which crops may be used for ethanol, set each year | n51-14 |
| National policy on sustainable aviation fuel: still a draft | n51-16 |
| Ujjwala: number of refills with a subsidy; new cooking gas connections reported on hold in 2026 | n51-18 |
| Star label list; industries still under Perform, Achieve and Trade | n51-9 |
| Bharatmala figures; the BOT agreement | n54-3, n54-4 |
| End dates: PMGSY-III and PM E-DRIVE (March 2028), AMRUT 2.0 (31 March 2027) | n54-5, n54-6, n56-2 |
| Opening of the Zojila tunnel; India's role at Chabahar port | n54-10, n54-11 |
| Start date of the Railways (Amendment) Act, 2025 | n55-1 |
| New aircraft rules from 1 January 2027 | n55-4 |
| Swadesh Darshan 2.0 after March 2026 | n55-6 |
| MPLADS guidelines; the border programme that is being closed | n57-3, n57-5 |
| Vodafone Idea dues; urban and rural tele-density | n58-3, n58-2 |
| Data protection rules: the main part starts in May 2027 | n58-6 |
| Satellite internet: Cabinet decision on spectrum, security clearance, start of service | n58-8 |
| Second flight of Vikram-I and other private launches | n58-11 |
| Infrastructure Risk Guarantee Fund: approval still awaited | n59-2 |
| Setting up of ITLA | n59-8 |

**Pillar 6: likely to change first**

| What to look for | Questions |
|---|---|
| Census 2027 results; report of the committee on demographic change | n60-3, n60-4 |
| List of cancer medicines with a capped trade margin | n61-3 |
| Health and nutrition schemes whose approval ended in March 2026: new approvals | n61-1, n61-5, n61-7, n61-14, n61-18, n61-21 |
| Draft National Food Security (Amendment) Bill, 2026 | n61-20 |
| Global Hunger Index: a new edition each October | n61-19 |
| Higher education regulator Bill, with a joint committee | n62-1 |
| PM POSHAN and Samagra Shiksha: new approvals | n62-4, n62-7 |
| Which States hold children back in Classes 5 and 8 | n62-11 |
| Status of the National Testing Agency; exam law | n62-12 |
| Limits under PM-Vidyalaxmi and the merit scholarship | n62-14, n62-9 |
| Skill India Programme: approval after March 2026, share of the stipend | n63-5 |
| Internship scheme: from pilot to full scheme | n63-7 |
| New poverty figures: national index, World Bank line and India's share below it | n64-1, n64-4 |
| Lakhpati Didi target; schemes that may be renewed or changed: DDU-GKY, PMJVK, Mission Shakti, Mission Vatsalya, schemes for senior citizens | n64-5, n64-7, n65-1, n66-2, n66-3, n66-5 |
| Rules under the VB-G RAM G Act | n64-6 |
| Supreme Court cases: Forest Rights Act, ₹8 lakh limit for the EWS, minority status State by State | n65-2, n65-4, n65-1 |
| Supreme Court case on the transgender persons law of 2026: final hearing expected early in 2027 | n66-6 |
| Abortion law: the Supreme Court asked in April 2026 for a change for minors who survive rape | n66-1 |
| New editions: Human Development Report, World Happiness Report, SDG India Index, National Indicator Framework | n67-1, n67-2, n68-2 |

## Choices made for you (say so if you want any changed)

- **A separate app** in this folder, not a new section in the live UPSC app. It can be moved in later.
- **907 questions**: the first 753 cover every topic at least once, with more where UPSC asks more. The first plan said
  750; pillar 6 has 78 topics, so it gets 78 questions and not 75. The other 154 are on pillars 1 and 2, which you asked
  for on 22 and 24 December 2026.
- **English**, like the UPSC app.
- **Index order**, so practice follows your reading. Pillar 1 comes first and is also the one UPSC asks most.
- **Nothing goes online** unless you ask. You asked for the code to be kept at
  `github.com/himanshu-narwaria/Economy-PYQ`; the photos of the book's index are left out, because that repository is public.
