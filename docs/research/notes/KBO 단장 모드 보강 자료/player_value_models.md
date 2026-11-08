# 야구 선수 가치 평가·트레이드 가치·FA 연봉 예측의 정량 모델 (세이버메트릭스·스포츠경제학)

게임 엔진의 `playerVal`·트레이드 평가·연봉 재계약 모델 보강용 근거 자료. 수치·공식 중심, 사실과 추정 구분, 출처 링크 포함.

---

## 1. WAR → 달러(surplus value) 환산 계수($/WAR)와 트레이드 가치 공식

### Takeaway
트레이드 가치의 산업 표준은 **surplus value = (WAR × $/WAR) − 계약상 지급액**이다. $/WAR은 2006년 약 $4.6M에서 2017년 $10.5M으로 성장했고, 최근에는 **비선형**(구간별 차등)으로 바뀌어 2WAR 이상 스타는 1승당 약 $13M, 롤플레이어는 ~$7M 수준이다.

### Cited Findings
- **Surplus value 정의 공식**: "Adjusted field value − salary = surplus value". Field value = free agency에서 해당 선수가 받을 금액 추정치. — [Baseball Trade Values](https://baseballtradevalues.com/valuing-major-leaguers)
- **선구적 정의(Guttridge-Wang, 2009)**: 모든 트레이드 요소를 경제가치로 환산 가능하며 "surplus value is the currency of exchange". 예: 시장가 1승=$4.5M, 계약 $6M의 2WAR 3루수 → $9M 가치 − $6M 지불 = $3M surplus. 상대에게서 $3M surplus를 받지 못하면 그냥 트레이드하지 말아야 한다. — [The Guttridge-Wang trade model (THT)](https://tht.fangraphs.com/the-guttridge-wang-trade-model/)
- **구체적 공식(prospect 대상)**: 순수익 계산에 6년 팀 통제 WAR 합계 × **8% 할인계수 0.82** × $6.5M/WAR = Gross Value. 여기서 arb 비용(2/3 WAR × 60% × $/WAR) + 3년 최저연봉 $1.5M을 빼서 Surplus Value 도출. 8% 할인 = "표준적 경제분석 할인율". — [The Point of Pittsburgh (2014)](https://thepointofpittsburgh.com/how-much-an-mlb-prospect-is-worth-updated-trade-surplus-values/)
- **arbitration 배율 룰오브썸**: arb 1년차 = FA 가치의 40%, 2년차 60%, 3년차 80% (평균 60%). Super Two(4년 arb)는 20-33-50-70%. — [The Point of Pittsburgh](https://thepointofpittsburgh.com/how-much-an-mlb-prospect-is-worth-updated-trade-surplus-values/); [Battery Power primer](https://www.batterypower.com/2019/2/10/18202698/baseball-analysis-primer-surplus-value)
- **$/WAR 역사(Matt Swartz, 실제 WAR·실제 계약 기반, 3년 이동평균)**: 2006 $4.6 → 2007 $5.3 → 2008 $5.6 → 2009 $5.7 → 2010 $5.8 → 2011 $6.4 → 2012 $6.9 → 2013 $7.5 → 2014 $7.7 → 2015 $8.7 → 2016 $9.6 → 2017 $10.5 (단위 M$). 연간 성장률 평균 약 8%. — [FanGraphs: The Recent History of Free-Agent Pricing](https://blogs.fangraphs.com/the-recent-history-of-free-agent-pricing/)
- **Swartz의 예측 $/WAR**: 2018 $11.1 → 2019 $11.7 → 2020 $12.4 → 2021 $13.2 → 2022 $13.9 (연 ~5.9% 성장 가정). — [FanGraphs](https://blogs.fangraphs.com/the-recent-history-of-free-agent-pricing/)
- **Swartz 방법론 특징**: 개별 projection을 쓰지 않고 실제 비용·실제 WAR만 사용(projection이 평균적으로 실제 WAR를 과대평가). 드래프트 픽 비용도 $/WAR에 포함. — [FanGraphs](https://blogs.fangraphs.com/the-recent-history-of-free-agent-pricing/)
- **최근 비선형 $/WAR(2025-26 오프시즌 실측, Ben Clemens)**: Steamer 1년차 투영 WAR 기준 구간 — 2WAR+ 선수 19명 평균 **$12.84M/WAR**, 1-2WAR 29명 **$8.51M/WAR**, 0-1WAR 41명 **$6.74M/WAR**. 단일 통합모델은 $11.23M/WAR. — [FanGraphs: What Are Teams Paying For A Win In Free Agency? 2026 Edition](https://blogs.fangraphs.com/what-are-teams-paying-for-a-win-in-free-agency-2026-edition/)
- **비선형 $/WAR 7년 시계열(2020-2026)**: 전체 평균 $10.62M, 0-1WAR $7.37M, 1-2WAR $8.60M, 2WAR+ $11.76M. 2024년 2+티어는 $14.13M까지 상승. — [FanGraphs](https://blogs.fangraphs.com/what-are-teams-paying-for-a-win-in-free-agency-2026-edition/)
- **스타 프리미엄 추세**: 2020-2023년 2WAR+ 티어는 0-1WAR 대비 약 40~55% 높은 $/WAR, 최근 3년은 **약 2배**. 최근 스타의 $/WAR은 상대적으로 30% 상승. — [FanGraphs](https://blogs.fangraphs.com/what-are-teams-paying-for-a-win-in-free-agency-2026-edition/)
- **모델링 세부**: 미래연도 보증금에 **연 5% 인플레**, aging으로 **연 0.4 WAR 감소**(Smith는 0.5 사용), 모두 2025 달러로 환산. 3-티어 모델의 평균절대오차 $8.5M vs 단일모델 $9.7M, 표준오차 13% 감소. — [FanGraphs](https://blogs.fangraphs.com/what-are-teams-paying-for-a-win-in-free-agency-2026-edition/)
- **DRaysBay 실무 규칙**: FanGraphs Steamer+ZiPS 결합 projection에서 향후 매년 **0.5 WAR씩 감소**시켜 aging·부상 리스크 반영. 이름 있는 방법 중 하나. — [DRaysBay surplus value calculator](https://www.draysbay.com/2017/12/10/16753906/surplus-value-calculator-2018-evan-longoria)
- **닫힌 시장 보정**: MLB는 30팀 폐쇄시장이라 효율성·유동성이 낮아 편차가 크다. 구단은 low/median/high 범위를 제시하며 포지션별 수요-공급 왜곡(구원투수 프리미엄, 2루수 할인)을 반영. — [Baseball Trade Values](https://baseballtradevalues.com/valuing-major-leaguers)
- **포지션별 $/WAR 차이**: 구원투수에게 지불된 1승당 금액은 **$16.4M**에 달함(레버리지 효과). — [FanGraphs: Positional Differences in the Price of WAR](https://blogs.fangraphs.com/positional-differences-in-the-price-of-war-2/)
- **fWAR의 계약 예측 정확도**: "FanGraphs' fWAR는 실제 MLB 계약을 8% 이내로 일관되게 예측했다"(2007 도입). — [ProPlayerTeam FAQ](https://www.proplayerteam.com/blogs/faq/what-is-fwar-in-baseball)

### Inferences
- 게임 엔진 `playerVal`을 단일 $/WAR로 두면 스타를 과소평가, 롤플레이어를 과대평가한다(실제 시장은 비선형). 완만한 근사로 **3-티어 계수**(0-1WAR ≈ $7M, 1-2WAR ≈ $8.5M, 2WAR+ ≈ $13M)를 쓰는 것이 실데이터를 가장 잘 재현한다.
- 트레이드 평가의 핵심은 양 팀의 "surplus 총합"을 맞추는 것. 절대 가치(field value)가 아니라 surplus로 비교해야 FA로 대체 가능한 선수(현 계약=시장가)가 자동으로 0 가치가 된다.

### Gaps
- 2027 이후 최신 $/WAR 실측치는 일부 유료화되어 표 전체를 확보하지 못함(2026 edition 본문 수치는 확보).
- KBO용 $/WAR 환산은 별도(7억~8억 원대, 아래 3번 항목 참조)이며 MLB 계수를 그대로 쓰면 안 됨.

---

## 2. 나이별 aging curve(피크 나이·쇠퇴율) 실증 수치

### Takeaway
세이버메트릭스 주류(델타법) 결론은 **타격 피크 26~28세, 이후 완만한 쇠퇴**. 전통적 요약은 "타자는 27-28세 피크, 33세까지 연 2-3 runs 감소, 33~38세 연 4-5 runs 감소, 38세 이후 더 급격". 학계(회귀법)는 29세 피크로 더 늦게 본다. 게임 파라미터로는 **연 0.4~0.5 WAR 감소**가 실무 근사치.

### Cited Findings
- **Tango 델타법 정의**: 같은 선수가 back-to-back 두 해를 뛴 차이를 나이 버킷에 모아 체인. 표본 편향(생존자·볼륨) 문제를 해결하는 방법. — [Tango on Baseball: Aging Patterns](https://www.tangotiger.net/aging.html)
- **Tango 결론**: 선수는 평균적으로 **28세에 피크, 31세가 근접**. 최악 연령군은 30·32·33세. 선수 마지막 시즌을 제거하면 피크가 뒤로 밀리는 착시 발생. — [Tango on Baseball](https://www.tangotiger.net/aging.html)
- **MGL/Tango 종합(2004)**: "주로 25-29세를 피크로 표기." 수비·주루는 스피드 의존이라 더 이른 피크. — [Tango on Baseball archives](https://tangotiger.net/archives/stud0291.shtml)
- **Hardball Times(2009) 델타법+가중치+생존편향 보정**: **피크 27-28세(26-28 plateau)**. 이후 33세까지 연 2-3 runs, 33~38세 연 4-5 runs 감소. 1908-2008 데이터에서 1980년 이후는 피크 28세로 뒤로 이동, 30대 선수 비중 급증(의학·훈련 발전). — [How do baseball players age? (THT)](https://tht.fangraphs.com/how-do-baseball-players-age-part-1/)
- **Baseball Prospectus 델타법 재검토(2020)**: 1977-2016 데이터에서 델타법 피크 OPS 나이 **26세**. 준모수 회귀(GAM)는 25세까지 리그평균 이하 → **27세 피크** → 32세 리그평균 이하로 하락. "피크와 최종 사이 OPS 약 300포인트 손실"(델타 기준). 델타법은 "평균 MLB 성적의 피크"를 재고, "평균 MLB 선수의 피크"를 재는 것이 아닐 수 있음. — [Baseball Prospectus: The Delta Method, Revisited](https://www.baseballprospectus.com/news/article/59972/the-delta-method-revisited/)
- **JC Bradbury 학술 연구(2009)**: 86시즌 종단 데이터, 다중회귀. **타자·투수 모두 약 29세 피크**(기존 추정보다 늦음). 타격·주루 등 운동 능력은 더 일찍, 볼넷 허용/득점 등 경험 의존 기술은 더 늦게 피크. 이것이 "Aging Wars" 논쟁의 학계 측 주장. — [Journal of Sports Sciences (Taylor & Francis)](https://www.tandfonline.com/doi/abs/10.1080/02640410802691348)
- **생존자 편향(선별표본)**: back-to-back 두 해를 뛰는 선수만 표본에 남아 있어, 첫 해 성적에 럭이 섞이고 그 럭을 빼야(regression) 진짜 쇠퇴 기울기가 나옴. 미보정 시 유격수 수비가 연 9 plays 감소하나, 보정 후 연 5 plays. — [Fielding aging curves (THT)](https://tht.fangraphs.com/fielding-aging-curves/)
- **수비 피크**: 유격수 수비력은 **24~28세 피크**(보정 후), 최대 보정 시에도 28세를 넘지 않음. — [Fielding aging curves (THT)](https://tht.fangraphs.com/fielding-aging-curves/)
- **스윙 스피드 aging(2025)**: 22~31세는 매우 평탄(연 0.02 mph 감소), **31세 이후 연 0.31 mph** 감소. — [Tangotiger Blog: aging curve swing speed](https://tangotiger.com/index.php/site/article/aging-curve-swing-speed)
- **실무 적용(투영 시스템)**: ZiPS 다년 투영의 평균 연간 쇠퇴는 **0.4 WAR**(Ben Clemens), Sean Smith는 0.5 WAR/년 사용. — [FanGraphs 2026 FA pricing](https://blogs.fangraphs.com/what-are-teams-paying-for-a-win-in-free-agency-2026-edition/)
- **투수 노쇠 가속**: 선발투수는 부상 누적 시 노쇠가 가속되며 평균 ERA-가 연 **2.8 포인트** 악화. — [FanGraphs Fantasy: Starter Injury Accumulation Leads To Accelerated Aging](https://fantasy.fangraphs.com/starter-injury-accumulation-leads-to-accelerated-aging/)

### Inferences
- 게임 엔진에는 "26~28세 피크 + 30세 이후 가속 쇠퇴"의 2차 함수(또는 조각별 선형)가 무난. 단순 선형 근사는 **연 0.4~0.5 WAR** 감소가 업계 관행과 일치.
- 수비·주루(WAR 구성요소)는 타격보다 1~3년 이른 피크를 줘야 현실적(속도 지표 민감).
- 투수는 타자보다 노쇠 곡선을 더 가파르게(부상 누적) 설정하는 근거가 있음.

### Gaps
- KBO 데이터로 도출된 aging curve 실증 수치는 검색에서 명확한 1차 출처를 찾지 못함(아래 3번 Gaps 참조).

---

## 3. FA 계약 예측 모델(연봉 vs 성적 회귀, 계약 기간·총액) 및 중재(arbitration) 모델

### Takeaway
MLB에서 가장 널리 쓰이는 공개 연봉 예측 모델은 **Matt Swartz의 MLB Trade Rumors 중재연봉 모델**과 **FanGraphs의 티어별 $/WAR + 인플레 + aging 계약모델**이다. KBO에는 학술적 회귀모델(연차·FA 여부·경기력 지표 기반)이 존재한다.

### Cited Findings
- **MLBTR 중재 모델(핵심)**: Matt Swartz가 만든 알고리즘으로 선수의 **출전시간·포지션·역할·성적통계**를 보고 인플레를 반영해 중재연봉을 투영. 개별 비교선수(comps)를 직접 고르지 않음. 십수 년간 MLBTR이 발표. — [MLB Trade Rumors: Projected Arbitration Salaries](https://www.mlbtraderumors.com/2026/10/projected-arbitration-salaries-for-2027.html)
- **MLBTR 모델 정확도**: 2015년 예측의 평균오차 $303,061, 표준편차 $334,102. — [FanGraphs Community: A New Predictive Model](https://community.fangraphs.com/a-new-predictive-model-for-determining-arbitration-salaries/)
- **중재 연봉 구조**: 중재는 삭감이 아니라 인상만. arb 룰오브썸(위 1번). Super Two는 arb 4년. — [Baseball Trade Values](https://baseballtradevalues.com/valuing-major-leaguers); [Battery Power](https://www.batterypower.com/2019/2/10/18202698/baseball-analysis-primer-surplus-value)
- **계약모델 구성요소(FanGraphs)**: contract prediction = 1년차 Steamer 투영 WAR → 매년 0.4 WAR 감소 → 연 5% 인플레 → 2025 달러 환산 → 티어별 $/WAR 곱. 이 aging+inflation 방법이 FanGraphs의 연례 Trade Value Series 계약모델 기반. — [FanGraphs 2026 FA pricing](https://blogs.fangraphs.com/what-are-teams-paying-for-a-win-in-free-agency-2026-edition/)
- **비선형 계약모델의 통계 검정**: 순열검정(1,000회 무작위 분할) 결과 WAR 기반 분할이 무작위보다 우월(1,000회 중 단 1회만 앞섬), 우도비검정에서 표준오차 13% 감소. 단일 $/WAR는 스타 계약에 평균 $10M 과소, 롤플레이어에 $4M 과대 예측. — [FanGraphs 2026 FA pricing](https://blogs.fangraphs.com/what-are-teams-paying-for-a-win-in-free-agency-2026-edition/)
- **KBO 연봉 산정 회귀모델(박성배 2018)**: 독립변수 = 경력(연수)과 FA 유무. 선형회귀 결과 **선수연봉 = 연차 × 921.5 + FA유무 × (계수)** 형태의 모델 도출. 주성분분석 활용. — [KCI: 한국프로야구 선수들의 연봉 산정 모델 개발](https://www.kci.go.kr/kciportal/landing/article.kci?arti_id=ART002387619)
- **KBO 타자 연봉 결정요인(2019, JKDI)**: 독립변수 = PA, AB, R, H, 2B, 3B, HR, TB, RBI, SB, CS 등 경기력 지표로 회귀분석. — [한국프로야구 타자 연봉의 결정요인 (kdiss)](https://www.kdiss.org/journal/download_pdf.php?doi=10.7465/jkdi.2019.30.6.1375)
- **KBO vs MLB 연봉 결정요인 비교(황수웅 2018, 서울대)**: 2012~2016 KBO, 2004~2006 KBO, 2014~2016 MLB 비교. 시기·리그별 연봉 결정요인 분석. — [S-Space(서울대) 논문](https://s-space.snu.ac.kr/bitstream/10371/142067/1/000000150483.pdf)
- **KBO 선수 가치평가 요인 탐색**: 나이·경력 등 비경기 요인 포함 가치평가. (SBS 기사에서 인용) — [S-Space](https://s-space.snu.ac.kr/bitstream/10371/142067/1/000000150483.pdf)
- **스포츠경제학 학술: MLB aging 관련 계약 연구**: JC Bradbury는 선수 능력 피크를 29세로 추정(계약모델에서 노쇠 반영 근거). — [Journal of Sports Sciences](https://www.tandfonline.com/doi/abs/10.1080/02640410802691348)

### Inferences
- 재계약/연봉 모델은 (a) 성적(WAR/생산력) 회귀, (b) 서비스타임·FA 여부, (c) 나이(aging), (d) 인플레 4요소로 구성하면 MLB·KBO 실무와 정합.
- KBO는 FA 유무·연차가 연봉의 강한 결정요인(박성배 2018) → 게임의 "재계약 시 FA 프리미엄" 로직에 근거 부여.

### Gaps
- KBO FA 계약기간·총액을 직접 예측하는 공개 정량모델은 찾지 못함(연봉 결정요인 연구만 존재). 총액 = 연봉 × 기간으로 근사하는 수준.
- MLB 계약 예측모델의 함수 형태(선형 vs 로그) 세부계수는 대부분 유료/비공개.

---

## 4. 드래프트 지명권(픽)의 가치 평가(surplus value of draft picks)

### Takeaway
지명권 가치는 **NPV(순현재가치) 기반 surplus value**로 평가하며, 상위 픽 가치가 급격히 감소하다 **약 40순위에서 완만해지고 116순위 부근에서 평탄**해진다. 1순위~5순위 픽은 각각 약 **$28M**, 116순위 이후도 약 $1.5~2M의 가치.

### Cited Findings
- **지명권 가치 = NPV 방법**: 시그닝보너스(초기투자)를 음수로, 선수가 팀통제 6년간 낸 WAR를 $/WAR로 환산한 연간 현금흐름을 할인율로 현재가치화. 이후 변동비(팀통제 기간 지급 연봉 ≈ 시장가치의 31%)와 보너스를 차감 → NPV = surplus value. — [CUNY 학위논문: MLB Rule IV Draft Valuing Draft Pick Slots](https://academicworks.cuny.edu/cgi/viewcontent.cgi?article=1759&context=cc_etds_theses)
- **감소 패턴 수치**: 상위 40픽까지 급감, 40픽부터 감속, **116픽 부근에서 평탄**. 상위 5픽은 각각 NPV **$28.1M**(엘리트 FA 연봉 수준), 25픽까지는 평균 이상 MLB 선수 연봉급, 116픽 이후도 NPV $1.5M 초과(10% 할인율 시 최고 $4.9M). 최고 선수는 NPV $208M 초과. — [CUNY 논문](https://academicworks.cuny.edu/cgi/viewcontent.cgi?article=1759&context=cc_etds_theses)
- **할인율**: 사모 구단 자본비용이 불명확해 두 개 할인율로 범위 산정(일반적으로 5~10% 사용). — [CUNY 논문](https://academicworks.cuny.edu/cgi/viewcontent.cgi?article=1759&context=cc_etds_theses)
- **FanGraphs 드래프트픽 업데이트(2019)**: $9M/WAR로 각 픽의 present-value WAR 산출 후 슬롯 금액(보너스)을 차감해 현재가치 도출. 1라운드 픽을 실제 WAR에 맞게 소폭 상향·평활화. — [An Update on How to Value Draft Picks (FanGraphs)](https://blogs.fangraphs.com/an-update-on-how-to-value-draft-picks/)
- **드래프트 평가 회귀모델(TDK)**: WARE_7 = OLS 회귀 `WAR_7 = log(Overall Pick) + Position + School`. surplus WAR = 실제 WAR_7 − WARE_7. SV = WAR_7 × $/Win. 로에스(loess)로 기대 surplus value(ESV) 산출 후 SVOE = SV − ESV. — [TDK Baseball: Evaluating the MLB Draft](http://tdkbaseball.com/evaluating-the-mlb-draft-creating-a-model/)
- **드래프트 슬롯 기대 WAR(StatsPlus)**: 기대 WAR은 지수함수(exponential curve) 적합. "복권 당첨" = 기대 WAR 1.0 미만 슬롯에서 배출된 5.0+ WAR 선수. — [OMLB StatsPlus: Surplus Draft Value](https://statsplus.net/omlb/surplusdraftvalue/)
- **Tier 1 픽(1-7순위) NPV(FanGraphs 2019 이전)**: Gross Present Value 약 $15.4M(2005년 달러), 5% 할인. 연도별 marginal cost = 1년차 $500K, 2년차 $750K, 3년차 시장가의 31%, 4년차 44%, 5·6년차 61·64%. — [Baseball Prospectus: Lies, Damned Lies: Valuing Draft Picks](https://www.baseballprospectus.com/news/article/4368/lies-damned-lies-valuing-draft-picks/)

### Inferences
- 게임의 드래프트 픽 → playerVal 환산 시, **log(지명순위) 기반 지수 감소** 함수가 실증과 부합. 상위 5픽에 큰 가중, 40픽 이후 완만, 116픽 이후 평탄.
- 지명권 surplus는 초기 보너스 비용이 낮아 "적은 WAR만 내도 이익"이 나는 구조 → 게임에서 유망주 기대값에 보너스 비용 차감 로직 반영 가능.

### Gaps
- 2024~2026 최신 드래프트 슬롯 금액·새 CBA(Prospect Promotion Incentive) 반영 픽 가치표의 정량 수치는 확보하지 못함.

### 보탬: 유망주 FV 등급 → surplus value·기대 WAR 표(FanGraphs 2026 개정)

FanGraphs가 2005~2018 유망주 순위를 FV 등급으로 변환하고 팀통제 기간 WAR를 2026 달러로 환산한 최신 표. 각 등급별 **기대 surplus value / 기대 WAR / 스타 확률**(스타 = 팀통제 기간 중 4WAR 이상 시즌 2회). — [FanGraphs: Introducing an Updated Method for Prospect Valuation](https://blogs.fangraphs.com/introducing-an-updated-method-for-prospect-valuation/)

| FV | 유형 | 기대 surplus value | 기대 WAR | 스타 확률 |
|---|---|---|---|---|
| 70 | 타자/투수 | $195M | 27.5 / 27 | 87.5% |
| 65 | 타자/투수 | $95M | 13.5 | 40.0% |
| 60 | 타자 | $82M | 12.5 | 33.0% |
| 60 | 투수 | $70M | 11 | 21.0% |
| 55 | 타자 | $55M | 8 | 17.5% |
| 55 | 투수 | $45M | 7 | 7.0% |
| 50 | 타자 | $45M | 7 | 13.5% |
| 50 | 투수 | $33.5M | 5 | 7.0% |
| 45+ | 타자 | $18.5M | 3.2 | 6.0% |
| 45+ | 투수 | $15M | 2.6 | 3.0% |
| 45 | 타자 | $14.5M | 2.5 | 3.5% |
| 45 | 투수 | $9.5M | 1.6 | 1.5% |
| 40+ | 타자 | $8M | 1.2 | 1.8% |
| 40+ | 투수 | $7M | 1.0 | 1.0% |
| 40 | 타자 | $5.5M | 0.75 | 0.8% |
| 40 | 투수 | $4M | 0.55 | 0.4% |
| 35+ | 타자 | $2M | 0.3 | 0.4% |
| 35+ | 투수 | $1.5M | 0.25 | 0.4% |

추가 사실: 같은 FV에서 **투수가 타자보다 surplus·WAR·스타확률 모두 낮다**(65 이상 제외). 50FV 이상 전체 유망주 surplus 합계 $5.7B, 50FV 미만도 $6.3B(전체 약 $12B). 이전(Edwards 2019) 방법 $6.3B → 인플레 반영 $8.2B → 신방법 $12.1B. — [FanGraphs](https://blogs.fangraphs.com/introducing-an-updated-method-for-prospect-valuation/); 구 FV→달러표는 [Lance Brozdowski/FanGraphs 2018](https://blogs.fangraphs.com/updating-prospect-valuations/)

---

## 5. KBO(한국)에서의 WAR·연봉·가치 상관 연구

### Takeaway
KBO에서도 FA 시장의 **1 WAR당 가격**이 실측되었고, 최근 재계산치는 **약 7.9억 원/WAR**(2019 계약자 기준). SBS 집계로는 2015년 이후 10구단 시대 FA 1승 평균가 약 **4억 9903만 원**. KBO 연봉은 "연차·FA 유무"가 강한 결정요인이며, KBO 고유 WAR 계산·가치평가 연구가 존재.

### Cited Findings
- **KBO 1WAR당 가치 시계열(블로그 실측, FA 계약 ÷ 해당 선수의 계약기간 WAR)**:
  - 2014 계약자: **약 6.57억 원/WAR**
  - 2015: **약 7.95억 원/WAR**
  - 2016: **9.04억 → 9.50억 원/WAR**(계약 종료 후 재계산)
  - 2017: **6.8억 → 7.9억 원/WAR**
  - 2018: **7.05억 → 8.9억 원/WAR**
  - 2019: **6.81억 원/WAR**
  - 종합(2019 계약자까지): **1 WAR당 793,128,172원 ≈ 7.93억 원**. 4년 전(7.44억)보다 5천만 원 상승.
  — [네이버 블로그: 4년만에 리뉴얼하는 KBO 선수 1 WAR당 가치](https://m.blog.naver.com/vlrmqpdj1234/222909510626)
- **KBO S급 선수의 가성비(위 출처)**: 양의지 5.24억/WAR, 최정 3.01억/WAR, 김현수 6.38억/WAR, 김광현 5.47억/WAR, 최형우 4.70억/WAR. "FA는 S급 선수에게 큰 돈을 투자하는 편이 가성비가 좋다"는 결론(스타 프리미엄이 KBO에도 존재). — [네이버 블로그](https://m.blog.naver.com/vlrmqpdj1234/222909510626)
- **SBS 집계(2015년 이후 10구단 시대)**: 각 팀 FA 지출 총액 **5,798억 1,500만 원**, FA 계약 선수들이 계약기간만큼 이전 시즌 올린 WAR 합 **약 1169** → **1 WAR당 4억 9,903만 원(약 5억 원)**. 2017년 말(투수 가뭄)이 "1승의 가격"이 최고점(봉중근 11.9억/WAR, 차우찬 10.39억/WAR). — [SBS News: 승리의 가격은 얼마일까?](https://news.sbs.co.kr/news/endPage.do?news_id=N1007002365)
- **KBO 개별 예시(SBS)**: 양의지 2018 NC 4년 125억, 계약 전 4시즌 WAR 19.9 → 1승당 6억 2,783만 원. 실제 4년 WAR 23.04 → 5억 4,253만 원. 2022 두산 6년 152억, 직전 6년 WAR 32.49 → 1승당 4억 6,784만 원(나이 때문에 4년 전보다 저렴). — [SBS News](https://news.sbs.co.kr/news/endPage.do?news_id=N1007002365)
- **KBO 연봉 결정요인(정지규 2022)**: KBO 선수 연봉이 리그 규모·국가경제 수준 대비 적정한지 검토. — [과학기술 지식인프라/ScienceON](https://scienceon.kisti.re.kr/srch/selectPORSrchArticle.do?cn=ART002925471)
- **KBO 타자력 지수 제안(홍정수 2016)**: MLB와 동일 방식으로 KBO 타자력 지수를 만들고 MLB WAR과 비교 검증. — [KoreaScience](https://koreascience.kr/article/JAKO201617559402276.pdf)
- **KBO WAR 이해·계산**: KBO 구단들은 WAR을 연봉 협상·트레이드 가치 평가·FA 계약에 활용. FanGraphs가 KBO 리더보드(fWAR)도 제공. — [만물상회: 한국 야구의 WAR](https://withallai.com/entry/); [FanGraphs KBO Leaders](https://www.fangraphs.com/leaders/international/kbo)
- **KBO 연봉 산정 회귀모델(박성배 2018)**: `선수연봉 = 연차 × 921.5 + FA유무 × (계수)` 형태. — [KCI](https://www.kci.go.kr/kciportal/landing/article.kci?arti_id=ART002387619)
- **KBO vs MLB 연봉 요인 비교(황수웅 2018)**: 리그 특성에 맞는 연봉 책정 지표 개발 기초자료. — [S-Space](https://s-space.snu.ac.kr/bitstream/10371/142067/1/000000150483.pdf)

### Inferences
- KBO 게임의 $/WAR(원화) 계수는 **7~8억 원/WAR** 구간이 최근 실측과 부합. 단 단순 총액÷과거WAR 방식은 계약기간 중 실제 생산으로 재계산하면 값이 악화되는 경향(과거 성적 과대 기대) → 모델에 "기대 WAR < 과거 WAR" 할인 필요.
- KBO도 스타 프리미엄 존재(양의지·최정 등 S급의 WAR당 가격이 낮음) → MLB식 비선형 $/WAR을 KBO에도 적용할 근거.
- KBO 연봉 결정에 "연차·FA 여부"가 강하게 작동 → 재계약 모델의 서비스타임 파라미터 근거.

### Gaps
- KBO FA 계약 **기간·총액을 직접 예측**하는 공개 정량모델은 찾지 못함(연봉 결정요인·1WAR당 가격 수준의 연구만 존재).
- KBO WAR의 신뢰도·계산방식 표준화(수비 지표 한계)에 대한 1차 학술 검증은 제한적. 위 네이버 블로그·SBS 수치는 언론/개인 분석으로 피어리뷰 아님.
- KBO aging curve(피크 나이·쇠퇴율) 실증 수치는 명확한 출처 미확보.

---

## 6. 리스크(부상·노쇠) 반영 방식

### Takeaway
공개모델들이 리스크를 반영하는 표준 방식은 **① aging으로 매년 0.4~0.5 WAR 차감, ② 다년 계약의 시장 불확실성에 할인율(5~8%) 적용, ③ 기대 WAR < 과거 WAR(projection은 실제 WAR를 과대평가), ④ 투수는 부상 누적 시 노쇠 가속**. 부상확률 자체를 정량화한 공개 모델(스포츠인포솔루션·DVS 등)도 존재하나 세부계수는 비공개/유료 경향.

### Cited Findings
- **Aging 차감(표준 관행)**: 다년 투영에서 향후 매년 0.4 WAR(Clemens) ~ 0.5 WAR(Smith) 감소로 노쇠·부상 리스크를 흡수. — [FanGraphs 2026 FA pricing](https://blogs.fangraphs.com/what-are-teams-paying-for-a-win-in-free-agency-2026-edition/); [DRaysBay](https://www.draysbay.com/2017/12/10/16753906/surplus-value-calculator-2018-evan-longoria)
- **할인율(미래 불확실성)**: prospect/trade 가치 계산에 8% 할인율이 "표준". 미래 불확실성이 클수록 할인이 커져(음의 효용) 뒷부분 가치를 깎음. — [The Point of Pittsburgh](https://thepointofpittsburgh.com/how-much-an-mlb-prospect-is-worth-updated-trade-surplus-values/); [DRaysBay](https://www.draysbay.com/2017/12/10/16753906/surplus-value-calculator-2018-evan-longoria)
- **과대평가 보정(Swartz)**: projection 시스템은 평균적으로 실제 WAR를 **과대평가**한다(과거 PECOTA 등). 그래서 실제 비용·실제 WAR만 쓰는 방법을 채택. FA 도달 선수는 계약 연장 선수보다 projection을 빗나갈 확률이 높다(선택편향). — [FanGraphs: The Recent History of Free-Agent Pricing](https://blogs.fangraphs.com/the-recent-history-of-free-agent-pricing/)
- **뒷부분 계약의 높은 $/WAR**: "계약은 일반적으로 선수 전성기 이후 $/WAR이 높은 연도를 포함해 AAV를 낮춘다." 노쇠 연도를 계약에 포함하는 구조를 시장이 인식. — [FanGraphs (Matt Swartz 댓글)](https://blogs.fangraphs.com/the-recent-history-of-free-agent-pricing/)
- **투수 노쇠·부상 가속**: 선발투수는 부상 누적 시 노쇠가 가속(평균 ERA- 연 2.8 포인트 악화). — [FanGraphs Fantasy](https://fantasy.fangraphs.com/starter-injury-accumulation-leads-to-accelerated-aging/)
- **부상 리스크 정량모델(공개)**: Sports Info Solutions의 다년 부상 리스크 모델이 어느 선수가 가장 많은 결장을 할지, 어떤 요인이 중요한지 투영. — [Sports Info Solutions: Multi-Year Injury Risk Model](https://www.sportsinfosolutions.com/2025/09/10/introducing-our-multi-year-injury-risk-model/)
- **투수 부상 burden 모델(학술, 2022)**: 프로야구 투수의 부상 부담(burden)을 예측하는 임상모델 개발. — [IJSPT / Scholasticahq](https://ijspt.scholasticahq.com/article/39741-development-of-an-injury-burden-prediction-model-in-professional-baseball-pitchers); [PDF](https://ijspt.org/wp-content/uploads/2022/11/16-Bullock1.pdf)
- **투구 페이스·나이·선발역할과 부상 상관**: 투구 간격 감소 등이 부상 확률 증가와 연관, 나이·선발 역할도 요인. — [PubMed](https://pubmed.ncbi.nlm.nih.gov/41988849/)
- **MLB 공식 투수 부상 보고서(2024)**: MLB의 투수 부상 보고서는 시즌 중 부상이 정체 또는 감소 추세라 언급("trickle-down" 요인 지목). — [MLB.com: Report on Pitcher Injuries](https://www.mlb.com/news/mlb-releases-report-on-pitcher-injuries-2024)

### Inferences
- 게임 엔진의 리스크 반영 최소세트: (a) 나이에 따른 aging 차감(0.4~0.5 WAR/년), (b) 다년 계약/유망주 가치의 8% 할인, (c) 투수·고령 선수에 대한 부상확률 가산, (d) "과거 WAR의 기대값은 할인" 원칙.
- 부상확률은 순수 확률모델보다 **나이×포지션(투수)·부상이력**의 승수(multiplier)로 근사하는 것이 공개데이터 한계 내에서 실용적.

### Gaps
- 부상 리스크 확률의 구체적 계수(SIS·DVS 모델 등)는 공개되지 않음(유료/블랙박스). 공개 1차 출처로는 계수 확보 불가.
- aging을 부상확률과 별개로 다룰지 결합할지에 대한 표준 합의는 공개자료에서 확인되지 않음.

---

## 종합 메모(게임 엔진 반영용)

- **$/WAR 계수**: MLB는 티어별 $7M(0-1) / $8.5M(1-2) / $13M(2+). KBO는 1WAR당 약 7~8억 원(FA 실측 4.99억~7.93억 범위).
- **Surplus 공식**: `playerVal = Σ_연도 [ (기대WAR_연도 × $/WAR_연도) ] − Σ_연도[지급연봉_연도]`, 기대WAR_연도 = 1년차 투영 − 0.4~0.5×(연도−1).
- **Aging**: 타격 26~28 피크, 이후 완만·30세 이후 가속. 수비/주루는 1~3년 이른 피크.
- **재계약/FA 연봉**: 성적회귀 + 서비스타임/FA 여부 + aging + 인플레. KBO는 연차·FA 유무가 강한 결정요인.
- **지명권**: log(순위) 기반 지수 감소, 40픽까지 급감→116픽 평탄. 상위 5픽 ≈ $28M, 116픽 이후 ≈ $1.5~2M.
- **리스크**: aging 차감 + 8% 할인 + 투수/고령 부상 가산 + projection 과대평가 보정.

### 전체 Gaps(미해결)
- 2027+ 최신 $/WAR·드래프트 슬롯 금액 실측치 일부 유료화로 미확보.
- KBO 계약기간·총액 직접 예측모델, KBO aging curve 실증치, 부상확률 세부계수는 공개 1차 출처 미확보.
- 일부 KBO 수치(네이버 블로그, SBS)는 언론·개인 분석으로 피어리뷰 아님 → 참고용.

