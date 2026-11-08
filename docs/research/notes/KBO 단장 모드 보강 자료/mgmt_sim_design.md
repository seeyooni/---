# 야구·스포츠 경영 시뮬레이션 게임의 '깊이' 설계 참조

조사 범위: OOTP(Out of the Park Baseball), Football Manager(FM), Baseball Mogul, MLB The Show Franchise 등 프런트 오피스 류 게임.
목적: KBO 단장 모드의 위임·진행·경제·기록 시스템을 보강할 아이디어 도출.
작성 원칙: 게임별 구체 사례, 사실과 의견 구분, 한국어. 각 항목에 출처 링크.

## 위임/자동화를 어떻게 설계해 '부담 vs 통제'를 균형 잡는가

### Takeaway
OOTP와 FM 모두 "책임 항목을 하나씩 켜고 끄는 개별 토글(delegation)" 방식으로, 플레이어가 **원하는 항목만 직접 하고 나머지는 스태프에게 넘기는** 구조를 취한다. 핵심 설계는 (1) 항목별 위임, (2) 위임처(담당자)의 능력치가 결과 품질을 좌우, (3) 위임한 항목은 게임이 알아서 처리하되 "예외"만 플레이어에게 되돌려 알림 — 이 세 가지다.

### Cited Findings
- OOTP의 **Manager Options > Team Control Settings**는 라인업/뎁스, 액티브 로스터 이동, 트랜잭션(영입·방출), 트레이드 개시/대응, 드래프트, 국제 FA, 팀·마이너 인사 영입/해고, 마이너 영입/방출, 마이너 승격/강등/전략, 마이너 라인업을 **각각 독립적으로** 본인 또는 감독(Manager)에게 위임할 수 있다. — [OOTP Manual, Manager Options](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=help_manager_home_page.options)
- 위임한 라인업/뎁스는 감독이 **매주, 또는 로스터 이동이 있을 때마다** 조정한다. — [OOTP Manual, Manager Options](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=help_manager_home_page.options)
- OOTP의 **Vacation Settings**는 위임과 별개로 "휴가 중" 행동을 항목별로 정의하며, 각 드롭다운에 **"Use Current Settings"**(평소 설정 유지 = 아무도 안 함) 옵션이 있어, 휴가 중 트레이드를 막을지 허용할지 선택할 수 있다. 위임 항목을 본인이 쥐고 휴가 설정을 "Use Current Settings"로 두면 **아무도 책임지지 않아** 최소 유지보수만 이뤄진다(설계 주의점으로 명시). — [OOTP Manual, Manager Options](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=help_manager_home_page.options)
- FM26는 **Responsibilities(책임) 메뉴**에서 태스크를 감독 개인이 쥘지 스태프에게 넘길지 항목별로 재배정한다(예: 프리시즌 친선경기·프레스 컨퍼런스를 수석코치에게 위임). — [Football Manager 공식, "Delegating for success in FM26"](https://www.footballmanager.com/the-dugout/delegating-success-football-manager-26)
- FM에서 위임 품질은 위임받는 스태프의 **속성**에 달려 있다. 스카우팅을 위임하려면 유능한 스카우트와 **수석 스카우트(Chief Scout)** 를, 계약협상을 위임하려면 **단장(Director of Football)** 을 갖춰야 한다(각각 Judging Potential/Current Ability, Negotiating 속성이 중요). — [Football Manager 공식, "Delegating for success in FM26"](https://www.footballmanager.com/the-dugout/delegating-success-football-manager-26)
- Operation Sports 가이드: FM에는 "올바른/틀린 위임 세팅이 없다." 경험자들이 흔히 넘기는 것=친선경기·프레스 컨퍼런스·훈련 스케줄·리저브/유스 경기, 반드시 본인이 쥐는 것=영입/방출·계약 연장·경기 전술·개인 훈련 계획. — [Operation Sports, FM26 위임 가이드](https://www.operationsports.com/which-responsibilities-you-should-and-shouldnt-delegate-in-football-manager-26/)
- 위임 판단의 세 기준(OS 제시): "이해가 안 된다", "지루하다", "스태프를 신뢰한다". 과도한 위임은 진행 속도를 좌우한다("모든 책임을 직접 지면 게임 진행이 astronomically 느려진다"). — [Operation Sports, FM26 위임 가이드](https://www.operationsports.com/which-responsibilities-you-should-and-shouldnt-delegate-in-football-manager-26/)
- OOTP에서 **감독 교체 버프/위임 감독의 능력**은 실제 결과에 영향을 준다: 감독에게 라인업을 위임하면 그 감독이 조정하지만, 최적이 아닌 백업을 기용할 수 있다(자동 최소 변경 경고문). — [OOTP Manual, Manager Options](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=help_manager_home_page.options)

### Inferences
- "부담 vs 통제" 균형의 핵심 장치는 **항목 단위 on/off + 위임처의 능력치 = 결과 품질**이다. 플레이어는 중요 항목만 쥐고 나머지를 넘겨 진행 속도를 확보하며, 위임한 항목도 스태프 능력에 따라 결과가 달라져 "누구에게 맡기느냐"가 새로운 의사결정이 된다.
- KBO 단장 모드에 적용 시: 드래프트·FA·외국인·트레이드·재계약 등 항목을 **각각 "직접/스태프 위임" 토글**로 제공하고, 위임 시 담당 스카우트/코치의 능력치에 따라 결과 오차가 커지는 구조가 자연스럽다. 또한 OOTP의 "Vacation Settings + Use Current Settings" 함정(위임 안 한 항목은 휴가 중 멈춤)은 **연속 진행(자동 진행) 설계 시 반드시 문서화해야 할 예외 규칙**의 좋은 선례다.

### Gaps
- FM26의 "정책 설정·예외 승인"에 해당하는, 위임된 작업이 특정 임계값을 넘으면 플레이어에게 승인을 요청하는 구체 메커니즘은 자료에서 명확히 확인되지 않음. OOTP에는 Exit Auto-Play가 유사하나, FM의 위임 예외 알림 흐름은 추가 조사 필요.

## 시뮬레이션 진행 속도·정보 밀도(한눈에 파악) 설계 사례

### Takeaway
두 게임의 공통 패턴은 **"빠른 일괄 진행(auto-play/continue)"과 "진행 중 표시되는 정보 화면"을 분리**한 것이다. OOTP는 auto-play 중 표시되는 화면을 정보량(스탠딩/리더보드 vs 간단 다이얼로그)과 속도 중에서 플레이어가 고르게 하고, 진행을 멈추는 트리거(Exit Auto-Play)를 세밀하게 설정하게 한다. 정보 밀도는 "탭(리포트) 단위 분리"로 관리한다.

### Cited Findings
- OOTP의 auto-play는 지정한 날짜까지 **모든 리그를 동시에** 진행하며, 플레이의 기본 리듬은 "관리 작업 → 일정 기간 auto-play → 결과 확인 → 반복"이다. — [OOTP Manual, Simulating Games (Auto-Play)](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=auto_play_simulating_games)
- auto-play 중 **Display 옵션**이 있다: 기본은 **스탠딩/리더보드 화면**(간소 순위+리더보드+헤드라인)이고, 느릴 경우 **"simple dialog"**(진행 날짜 + 내 팀 성적만)로 바꿔 속도를 높인다. 두 옵션을 언제든 전환 가능하다. — [OOTP Manual, Simulating Games (Auto-Play)](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=auto_play_simulating_games)
- auto-play는 **ESC 키**로 즉시 정지한다. — [OOTP Manual, Simulating Games (Auto-Play)](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=auto_play_simulating_games)
- **Exit Auto-Play**: 부상(심각도 임계값 지정: "부상 제한 없음"~"2개월 이상"), DTD 부상(성능 저하 % 임계값), 마이너 부상 알림, DL 복귀 가능 시점, 개인 메시지 수신, 트레이드 제안 수신 등 **이벤트별로 정지 여부를 설정**한다. — [OOTP Manual, Manager Options](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=help_manager_home_page.options)
- Exit Auto-Play를 끄면 중요한 뉴스/기회를 놓칠 수 있다는 경고가 매뉴얼에 명시돼 있다(예: 유격수 부상 시 컴퓨터가 최적이 아닌 백업을 기용). — [OOTP Manual, Manager Options](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=help_manager_home_page.options)
- **Do Not Disturb** 모드를 켜면 AI가 모든 것을 처리하고 auto-play를 절대 방해하지 않는다(들어오는 트레이드 제안은 무시, 나가는 제안도 안 함). — [OOTP Manual, Manager Options](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=help_manager_home_page.options)
- 정보 밀도 관리: OOTP는 정보를 **리포트(화면) 단위로 분리**한다 — 리그 히스토리, 명예의 전당(투수/타자), 기록, 시즌/커리어 기록, 각종 리더보드, 팀별 리포트 등 수십 종의 리포트 페이지가 매뉴얼 목차에 나열됨. — [OOTP Manual index](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=help_manager_home_page.options)
- FM 전문가 논평(의견): FM은 "할 일(chores)이 너무 많다"는 비판이 있으며, 진행을 위해 프레스·친선경기 등을 위임하는 것이 사실상 필수라는 서술이 반복된다. — [Operation Sports, FM26 위임 가이드](https://www.operationsports.com/which-responsibilities-you-should-and-shouldnt-delegate-in-football-manager-26/); [YouTube, "Football Manager Has Too Many Chores"](https://www.youtube.com/watch?v=U8Y67SVTu2U)

### Inferences
- "진행 속도"는 단일 값이 아니라 **정보 표시 밀도 ↔ 시뮬 속도 ↔ 정지 트리거의 3중 트레이드오프**로 설계된다. 느린 기기/많은 데이터에서도 쾌적하게 하려면 "간단 표시" 모드가 필요하다.
- KBO 단장 모드 적용: 주간 진행 시 (a) "간단 진행"(날짜+성적만, 빠름) vs (b) "정보 표시 진행"(순위·헤드라인·내 팀 요약), (c) 중요 이벤트(부상·트레이드 제안·FA 소식)에서 자동 정지, (d) 그 정지 조건을 정책으로 on/off — 이 구조를 그대로 벤치마킹할 수 있다.

### Gaps
- FM의 "continue" 버튼이 진행 중 화면에 표시하는 정보 밀도 설계(어떤 정보를 상시 노출하는지)에 대한 1차 자료는 확보하지 못함. FM UI 분석(GDC/디자인 블로그) 추가 조사 필요.
- MLB The Show Franchise의 진행 속도/정보 화면 설계에 대한 구체 자료는 이번 조사에서 확보하지 못함(아래 Gap 참조).

## 장기 세이브에서 재미를 유지하는 장치(역사·기록·은퇴·명예의 전당·연속성)

### Takeaway
OOTP는 **모든 리그·선수 데이터를 영구 보존**하여 수십 년 세이브에서 "역사 자체"가 콘텐츠가 되게 한다. 명예의 전당, 시즌/커리어 기록, 리그 히스토리, 감독 커리어 기록이 별도 화면으로 축적되고, 구단주도 노령화·은퇴·자녀 승계·매각으로 세대가 바뀌어 **세계가 살아있는 연속성**을 갖는다. 커뮤니티는 이런 누적 기록을 세이브 몰입의 핵심 동기로 꼽는다.

### Cited Findings
- OOTP는 MLB의 **전체 역사(1800년대 후반~현재)** 를 포함하며, 명예의 전당과 국제 리그가 기본 제공된다고 소개한다. — [OOTP 공식 홈](https://www.ootpdevelopments.com/out-of-the-park-baseball-home/)
- 명예의 전당 화면(League Menu > History > Hall of Fame)에서 선출 선수를 확인할 수 있고, 투수/타자 별도 화면과 **득표 이력(voting history)**, 감독 이력(managerial history) 등이 별도 리포트로 존재한다. — [OOTP Manual, Hall of Fame](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=hall-of-fame)
- 리그 히스토리 화면에 **시즌/커리어 기록, 리더보드, 시즌·커리어 기록** 리포트가 축적된다(매뉴얼 목차에 records, season_career_records, career_batting/pitching_register 등 다수 등록). — [OOTP Manual index](https://manuals.ootpdevelopments.com/index.php?man=ootp19&page=help_manager_home_page.options)
- 커뮤니티 사례(레딧): 사용자가 1901~2023 **122년 역사 시뮬**을 완주하고, 명예의 전당 브레이크다운과 다중 카테고리 커리어/시즌 리더를 공유하며 "연속성(continuity)"을 장점으로 언급. — [r/OOTP, "Finished a Historical Sim from 1901 to 2023"](https://www.reddit.com/r/OOTP/comments/1d2r48h/finished_a_historical_sim_from_1901_to_2023/)
- 세대 교체 연속성: OOTP **구단주는 노령화하여 은퇴하고, 팀을 새 구단주에게 매각하거나 자녀에게 승계**할 수 있다. 새 구단주는 성향이 크게 다를 수 있어 주의가 필요하다(소유권 변경이 새 서사가 됨). — [OOTP Manual, Ownership](https://manuals.ootpdevelopments.com/index.php?man=ootp23&page=ownership)
- 몰입 방법을 묻는 스레드: 유저들은 고교/JUCO/대학 피더 시스템까지 갖춘 대형 세계관을 만들고, **"장기 세이브에서 지루해질 것"에 대한 우려**와 이를 극복하는 방법을 논의한다(장기 세이브 유지가 실제 과제임을 시사). — [r/OOTP, "How do you immerse yourself in a fictional save?"](https://www.reddit.com/r/OOTP/comments/1m96xlq/how_do_you_immerse_yourself_in_a_fictional_save/)
- 커뮤니티 제안: 팬들은 **추가로 추적하고 싶은 기록 목록**을 포럼에서 논의(게임이 자동으로 못 담는 기록을 수동 추적하려는 수요 존재). — [OOTP 개발자 포럼, "Comprehensive List of Records to Track?"](https://forums.ootpdevelopments.com/showthread.php?t=370240)
- 몰입 관련 아이디어 스레드가 별도로 존재("Suggestions for Increasing Immersion") — 게임이 자동 생성하는 역사/서사 외에 몰입 요소에 대한 지속적 수요. — [OOTP 개발자 포럼, "Suggestions for Increasing Immersion"](https://forums.ootpdevelopments.com/showthread.php?t=206961)
- 논평(의견): OOTP의 주변 요소(역사/몰입)를 FM과 비교하며 "OOTP에 부족한 몰입 요소"를 지적하는 블로그 존재. — [loudpoet.com, "My newest data-informed obsession: OOTP26"](https://loudpoet.com/2026/01/18/my-newest-data-informed-obsession-ootp26/)

### Inferences
- 장기 세이브 재미의 핵심은 **"누적 기록의 가시성"** 이다. 명예의 전당·시즌/커리어 기록·감독 커리어가 별도 화면으로 자동 축적되면, 플레이어는 10시즌 이후에도 "내가 만든 역사"를 되돌아볼 대상이 생긴다.
- **세대 교체 이벤트**(구단주 은퇴·승계·매각)는 정적인 세계에 변화와 서사를 주입하는 저비용 장치다. KBO 단장 모드에도 구단주/구단 세대 교체, 은퇴 선수의 지도자 전환, 명예의 전당 자동 헌액 같은 연속성 장치가 응용 가능.

### Gaps
- KBO 단장 모드의 기존 문서(`docs/research/extracted/kbo_awards_hof.md`)와 대조되는 OOTP식 HOF 선출 임계값(득표 %·자격 연수)의 구체 수치는 매뉴얼 1차 자료에서 확보하지 못함.
- "재미 유지"의 정량 지표(장기 세이브 이탈률 등)는 공개 자료 없음.

## 경제 루프(예산·수입·지출·구단주/이사회 신뢰·해고) 설계 사례

### Takeaway
OOTP의 경제 루프는 **"구단주가 예산을 정하고 → GM이 수입·지출을 관리하고 → 구단주가 성적+재정+성향으로 신뢰를 판단해 해고"** 의 명확한 3단 구조다. 수입 7종·지출 8종이 세분화되어 있고, 경제 시스템 자체를 끌 수도 있다. 해고는 "시즌 기대치(Season Expectation)" 미달 시 성향(Patience)에 따라 결정되며, 구단주는 예산을 수입보다 적게 책정하는 것이 기본(더 현실적)이다.

### Cited Findings
- OOTP 구단주(owner)의 두 기능: **(1) 팀 예산 설정, (2) 인간 감독 채용/해고**. — [OOTP Manual, Ownership](https://manuals.ootpdevelopments.com/index.php?man=ootp23&page=ownership)
- 구단주 성향 4요소: **Patience**(성적 부진 시 해고 속도), **Fiscal Personality**(예산 운용), **Season Expectation**(시즌 기대치), **Opinion on Performance**(현재 성적에 대한 견해). 구단주는 노령화·은퇴·매각·자녀 승계로 교체된다. — [OOTP Manual, Ownership](https://manuals.ootpdevelopments.com/index.php?man=ootp23&page=ownership)
- 예산은 기본적으로 구단주가 정하며, **플레이오프 종료 다음 날** 매년 재설정된다. 구단주 성향에 따라 **예산 초과를 허용**하기도 한다. `Team Owner controls Budget?` 설정을 끄면 팀의 전체 수익을 GM이 쓸 수 있다. — [OOTP Manual, Ownership](https://manuals.ootpdevelopments.com/index.php?man=ootp23&page=ownership)
- 해고는 **팀 성적 + 재정 상태 + 구단주 성향**의 조합으로 결정된다. 원칙적으로 **시즌 기대치 미달**이면 해고 위험이 커진다. 커미셔너 모드 또는 **Cannot be Fired** 체크 시 면제. — [OOTP Manual, Ownership](https://manuals.ootpdevelopments.com/index.php?man=ootp23&page=ownership)
- OOTP 수입 7종: **Gate(입장료), Media(중계), Merchandise(굿즈), Playoff, Revenue Sharing(수익 분배), Owner infusion(구단주 증자), Cash from trades**. — [The Baseball Replay Journal, "Introduction to OOTP Finances"](https://baseballreplayjournal.substack.com/p/introduction-to-ootp-finances)
- OOTP 지출 8종: **Player salaries, Staff salaries, Cash spent in trades, Scouting, Player development, Draft costs, International Amateur Free Agency, Revenue sharing**. — [The Baseball Replay Journal, "Introduction to OOTP Finances"](https://baseballreplayjournal.substack.com/p/introduction-to-ootp-finances)
- 경제 시스템은 **끄고 플레이 가능**하다(설정이 숨겨져 있고 사전 시즌에만 변경 가능하다고 저자가 지적). — [The Baseball Replay Journal, "Introduction to OOTP Finances"](https://baseballreplayjournal.substack.com/p/introduction-to-ootp-finances)
- OOTP의 설계 철학: "핵심은 **GM 시뮬레이션**이며 그 위에 경기 모델이 얹혀 있다." — [The Baseball Replay Journal, "Introduction to OOTP Finances"](https://baseballreplayjournal.substack.com/p/introduction-to-ootp-finances)
- 커뮤니티: "Owner objectives(구단주 목표)를 끄는 사람이 많나?"라는 질문 스레드가 존재할 만큼, 구단주 목표 시스템은 호불호와 함께 "끄고 싶은 대상"이 되기도 한다. — [r/OOTP, "Do most people turn off Owner objectives?"](https://www.reddit.com/r/OOTP/comments/lmz3wo/do_most_people_turn_off_owner_objectives/)
- **주의(사실 구분)**: `worldleaguemanager.com`의 "Board Confidence 5요소(팬 50%·라커룸 20%·재정 10%·미디어 10%·코칭 10%)와 30% 위험 구간" 문서는 **FM이 아니라 동명의 브라우저 대안 게임(WLM) 자체 설계**다. FM의 실제 가중치는 아님 — [World League Manager 블로그, "Understanding Board Confidence"](https://worldleaguemanager.com/blog/understanding-board-confidence)
- FM 커뮤니티는 이사회 신뢰(board confidence) 로직에 대한 불만을 자주 제기한다(예: 11시즌째 리그·CL 우승에도 신뢰가 낮다는 스레드 제목). — [r/footballmanagergames, "Wtf is wrong with the board confidence in this game?"](https://www.reddit.com/r/footballmanagergames/comments/12rbdr2/wtf_is_wrong_with_the_board_confidence_in_this/)

### Inferences
- 경제 루프를 "재미"로 만드는 장치는 **예산 설정 주체(구단주)와 지출 결정 주체(GM)의 분리**, 그리고 그 사이의 **신뢰 판정 규칙(성적+재정+성향)** 이다. KBO 단장 모드의 CBT·적자 구단·주간 정산 구조에 "구단주 신뢰 게이지(성적+재정+성향)"를 추가하면 해고/압박 루프가 자연스럽게 붙는다.
- 수입/지출을 **항목별로 세분화하고 개별 on/off** 할 수 있게 하는 OOTP식 설계는, 리그 설정(경제 on/off)을 유연하게 하는 장점이 있다. 다만 "설정이 숨겨져 찾기 어렵다"는 저자의 지적은 **온보딩/발견성(discoverability) 리스크**로 기록해 둘 만하다.

### Gaps
- FM 실제 이사회 신뢰의 가중치·임계값에 대한 1차(공식) 자료는 확보하지 못함. 커뮤니티 스레드로만 존재(불만 위주).
- OOTP 구단주 목표(owner goals/objectives)의 구체 목표 유형·판정 방식 문서는 404로 확보 실패(매뉴얼 owner_goals 페이지 미존재).

## 성적 부진 시 경질·압박 시스템 사례

### Takeaway
게임의 경질 시스템은 "**기대치 대비 성적**"을 기준으로 하되 **구단주/이사회의 성향(인내심)** 이 완충 역할을 하는 구조다. 핵심 설계는 (1) 시즌 시작 시 명시적 기대치 제시, (2) 성적·재정·성향의 조합 판정, (3) 플레이어가 항상 "현재 신뢰도/견해"를 볼 수 있게 하는 것, (4) 해고를 원치 않는 플레이어를 위한 **면제 옵션(난이도 완화)** 제공이다.

### Cited Findings
- OOTP: 해고 판정은 **팀 성과 + 재정 상태 + 구단주 성향**의 조합. 시즌 기대치 미달 시 위험 증가. `Opinion on Performance`로 구단주 견해를 확인 가능. — [OOTP Manual, Ownership](https://manuals.ootpdevelopments.com/index.php?man=ootp23&page=ownership)
- OOTP: **Patience** 속성이 "기대치 이하 성적일 때 얼마나 빨리 해고하는가"를 제어. — [OOTP Manual, Ownership](https://manuals.ootpdevelopments.com/index.php?man=ootp23&page=ownership)
- OOTP: 시즌 시작 시 **구단주로부터 그 해 기대 수준에 대한 메시지**를 받는다. 해고·사임·재취업 흐름이 별도 문서(Leaving a Job / Getting Hired)로 정리돼 있다. — [OOTP Manual, Leaving a Job](https://manuals.ootpdevelopments.com/index.php?man=ootp24&page=leaving_job)
- OOTP: **Cannot be Fired** 옵션(또는 커미셔너 모드)을 켜면 절대 해고되지 않는다 — 해고 스트레스를 원치 않는 플레이어용 완충 장치. — [OOTP Manual, Ownership](https://manuals.ootpdevelopments.com/index.php?man=ootp23&page=ownership)
- FM: 이사회 신뢰가 낮아지면 경질 위험이 커지며, 커뮤니티는 로직의 불투명성에 불만(우승에도 신뢰가 낮다는 사례). — [r/footballmanagergames, board confidence 스레드](https://www.reddit.com/r/footballmanagergames/comments/12rbdr2/wtf_is_wrong_with_the_board_confidence_in_this/)
- WLM(브라우저 게임, FM 아님): 이사회 신뢰 5요소 가중치와 "30% 미만 = 위험 구간 경고 배너(Your position is under review)" 설계. **게임 자체 설계 사례로만 참고**. — [World League Manager 블로그](https://worldleaguemanager.com/blog/understanding-board-confidence)
- WLM: 기대치는 구단 명성(prestige)에 따라 조정(맨시티는 우승 기대, 하위 클럽은 중위권 안정으로 충분). — [World League Manager 블로그](https://worldleaguemanager.com/blog/understanding-board-confidence)
- 참고(현실 연구, 게임 아님): 실축 중도 감독 교체의 반사실 분석은 "클럽이 실제 성과 하락이 아니라 **결과 분산(outcome variance)** 에 반응한다"고 시사. — [Lundkvist et al., 2026, Journal of Sports Sciences](https://www.tandfonline.com/doi/full/10.1080/02640414.2026.2698238)
- 참고(현실 연구): Hope(2002)는 리그 승점 최대화를 목표로 한 감독 경질 모델을 제시. — [Hope, Cambridge Judge Business School](https://www.jbs.cam.ac.uk/wp-content/uploads/2020/08/hope-when-sack-manager.pdf)

### Inferences
- "압박"을 재미있게 만드는 핵심은 **투명성 + 완충**의 결합이다. 플레이어가 "왜 위험한지"(기대치 대비 어디서 미달인지)를 볼 수 있어야 납득하고, 인내심(성향)과 면제 옵션이 좌절을 완화한다. FM의 "이유를 알 수 없는 해고"가 반복적으로 비판받는 점은 이 투명성의 중요성을 역설적으로 보여준다.
- 현실 연구의 "결과 분산에 반응" 통찰은, 게임에서 **연속 패배(폼)** 같은 단기 변동을 압박에 반영하는 것이 실제 심리와 맞닿아 있음을 시사(이미 KBO 단장 모드의 팬심 연승/연패 항과 결이 같음).

### Gaps
- OOTP의 해고 판정에 쓰이는 구체 수치(신뢰 임계값·기대치 대비 허용 오차)는 공개 매뉴얼에 없음(내부 로직 비공개).
- FM 이사회 신뢰 경고 UI(문구·단계)의 1차 사례는 확보하지 못함.

## 커뮤니티가 '깊다'고 평가하는 요소 vs '불편/불친절하다'고 평가하는 요소

### Takeaway
커뮤니티는 **깊이 = 규정 정확성·트랜잭션 세밀함·커스터마이징·통계 모델**로, **불친절 = 설정 과다·미발견성(hidden settings)·반복적 잡무(chores)·진입장벽**으로 요약한다. 즉 "깊이"와 "불친절"이 **같은 기능의 양면**(옵션 많음, 시뮬레이션 정교함)인 경우가 많아, 설계의 관건은 **깊이는 유지하되 발견성·기본값·위임으로 진입장벽을 낮추는 것**이다.

### Cited Findings — '깊다' 평가
- OOTP vs Mogul: "OOTP는 더 in-depth하고 **모든 트랜잭션 규정을 따른다**. Mogul은 play-by-play가 낫지만 훨씬 아케이드하다." — [r/baseball, "OOTP Baseball vs Baseball Mogul?"](https://www.reddit.com/r/baseball/comments/1yi437/ootp_baseball_vs_baseball_mogul_which_is_better/)
- "OOTP가 압도적으로 낫다. **depth, 통계의 현실성, 개발진의 대응** 때문." — [OOTP 개발자 포럼, "Mogul Baseball or OOTP Baseball?"](https://forums.ootpdevelopments.com/showthread.php?t=229026)
- Baseball Prospectus: "표준 비교는 OOTP가 **depth·커스터마이징·더 강한 통계 모델**을 제공한다는 것." — [Baseball Prospectus, "Reviewing OOTP 11"](https://www.baseballprospectus.com/news/article/10676/out-of-the-park-reviewing-ootp-11/)
- OOTP는 "GM/Manager/both 중 무엇으로 플레이하나"처럼 **플레이 스타일 선택** 자체가 커뮤니티 담론이 될 정도로 역할 분리·커스터마이징 폭이 넓다. — [r/OOTP, "What mode do you all play in GM, Manager or both"](https://www.reddit.com/r/OOTP/comments/xysnhn/what_mode_do_you_all_play_in_gm_manager_or_both/)

### Cited Findings — '불편/불친절' 평가
- FM: "**FM IS TOO OVERWHELMING**" 스레드 존재. — [r/footballmanagergames](https://www.reddit.com/r/footballmanagergames/comments/1afck6a/fm_is_too_overwhelming/)
- FM: 프레스 컨퍼런스·선수 상호작용·전술/스태프 채용 등이 겹쳐 "과부하"라는 커뮤니티 지적(과도한 위임 대안으로 Touch 버전 권장). — [SI Forums, "For anyone that finds it too overwhelming..."](https://community.sports-interactive.com/forums/topic/449419-for-anyone-that-finds-it-too-overwhelming-or-too-much-micromanagement-try-fmt/)
- FM: "**게임이 너무 복잡해졌다**"(2군 포함 첫 친선경기까지 3시간) — [fmscout, "Game getting too complex"](https://www.fmscout.com/q-24103-Game-getting-too-complex.html)
- FM(영상): "왜 절반 이상의 FM 플레이어가 5시간을 못 넘기는가 — **잡무(chores)가 너무 많다**." — [YouTube, "Football Manager Has Too Many Chores"](https://www.youtube.com/watch?v=U8Y67SVTu2U)
- OOTP(전문 블로그, 의견): "OOTP는 새 플레이어에게 **완전히 압도적**이다. 숙련자도 설정을 맞추느라 원하는 것보다 많은 시간을 쓴다." 또한 경제 on/off 설정이 **숨겨져 있고 지침도 틀렸다**고 지적. — [The Baseball Replay Journal, "Introduction to OOTP Finances"](https://baseballreplayjournal.substack.com/p/introduction-to-ootp-finances)
- Baseball Mogul 진영(의견): "기능이 많아도 OOTP는 **너무 기괴(bizarre)** 할 때가 많다." — [Baseball Mogul Facebook 그룹](https://www.facebook.com/groups/baseballmogul/posts/4810742579150144/)
- Baseball Mogul 진영: "Mogul은 **그냥 클릭하고 플레이**한다. 매우 쉽고 매우 빠르다. 5살도 할 수 있다."(접근성 강조) — [Operation Sports Forums, "OOTP vs Baseball Mogul"](https://forums.operationsports.com/forums/forum/baseball/other-baseball-games/477254-ootp-vs-basebal-mogul)
- Fangraphs 리뷰(의견): "내가 Mogul을 OOTP만큼/더 하는 이유는 **시즌을 빠르고 쉽게 넘길 수 있어서**다. 모든 게 몇 단계면 끝난다." — [FanGraphs/TechGraphs, "Baseball Mogul, Still Pretty Dang Addictive"](https://techgraphs.fangraphs.com/review-baseball-mogul-still-pretty-dang-addictive/)

### Inferences
- 시장에 **두 개의 명확한 포지션**이 있다: OOTP=깊이/정확성/커스터마이징(불친절 감수), Mogul=빠름/단순/접근성(깊이 감수). KBO 단장 모드처럼 **단일 HTML·의존성 0**으로 접근성을 확보한 게임은, "깊이는 OOTP처럼, 진입장벽은 Mogul처럼"을 목표로 **기본값(합리적 프리셋)+단계적 위임 공개+발견성 좋은 UI**를 설계 원칙으로 삼는 것이 합리적이다.
- 반복적으로 언급되는 "숨겨진 설정/잡무"는 **기능 자체가 아니라 발견성·반복 노동의 문제**다. 이는 위임·프리셋·정보 요약으로 해결 가능한 영역(즉, 깊이를 깎지 않고도 불친절을 줄일 수 있음)이라는 시사점을 준다.

### Gaps
- MLB The Show Franchise 모드의 깊이 평가(구체적 호평/혹평)에 대한 한국어·영어 커뮤니티 자료는 이번 조사에서 확보하지 못함. 프런트 오피스류가 아니어서 범위에서 밀린 측면 — 후속 조사 권장.
- 각 게임의 정성 평가를 정량화한 서베이/리뷰 집계는 없음(대부분 포럼·개인 리뷰의 의견).

