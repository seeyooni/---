# 코드 지도 (CODE-MAP)

> ⚠️ **자동 생성 파일입니다. 직접 편집하지 마세요.** — `npm run codemap` 으로 갱신합니다.
> 문서에서 코드를 가리킬 때는 **줄 번호 대신 `모듈 › 심볼`** 을 쓰세요. 줄 번호는 금방 무효가 됩니다.

로드 순서는 `index.html` 의 script 태그 순서와 같습니다. 총 **18개 모듈 / 40,795줄 / 970개 최상위 심볼**.

## 요약

| # | 모듈 | 줄 수 | KBO_GM 네임스페이스 | 심볼 수 |
|---|---|---|---|---|
| 1 | `src/gm-schema.js` | 1,445 | `KBO_GM.*` | 63 |
| 2 | `src/gm-match-sim.js` | 975 | `KBO_GM.*` | 16 |
| 3 | `src/gm-weekly-sim.js` | 1,847 | `KBO_GM.* + KBO_GM.WeeklySim` | 24 |
| 4 | `src/gm-storage.js` | 649 | `KBO_GM.Storage` | 29 |
| 5 | `src/gm-draft.js` | 1,037 | `KBO_GM.Draft` | 39 |
| 6 | `src/gm-offseason.js` | 3,498 | `KBO_GM.Offseason + KBO_GM.FA` | 57 |
| 7 | `src/gm-spring-camp.js` | 1,344 | `KBO_GM.SpringCamp` | 27 |
| 8 | `src/gm-extensions.js` | 6,276 | `KBO_GM.Extensions` | 130 |
| 9 | `src/gm-setup.js` | 6,426 | `KBO_GM.Setup + KBO_GM.Rules` | 120 |
| 10 | `src/gm-economy.js` | 651 | `KBO_GM.Economy` | 55 |
| 11 | `src/gm-nonfa.js` | 513 | `KBO_GM.NonFA` | 30 |
| 12 | `src/gm-retro.js` | 475 | `KBO_GM.Retro` | 19 |
| 13 | `src/gm-legacy.js` | 792 | `KBO_GM.Legacy` | 37 |
| 14 | `src/gm-balance.js` | 316 | `KBO_GM.Balance` | 13 |
| 15 | `src/gm-frontoffice.js` | 708 | `KBO_GM.FrontOffice` | 30 |
| 16 | `src/gm-dept-heads.js` | 1,029 | `KBO_GM.DeptHeads` | 50 |
| 17 | `src/gm-ai-gm.js` | 640 | `— (전역 노출 없음)` | 35 |
| 18 | `src/gm-ui.js` | 12,174 | `KBO_GM.UI` | 196 |

## 모듈별 심볼

### `src/gm-schema.js`  (1,445줄 · `KBO_GM.*`)

- **class**: `Player`, `Team`, `GMGameContext`
- **function**: `expectedWar`, `playerSurplusManwon`, `getGrowthPreset`, `coachTraitRoll`, `coachTraitFamily`, `coachTraitsOf`, `computeCoachEffects`, `grade`, `kmh`, `costFor`, `getMinSalary`, `scoutSpreadOf`, `isScoutExactRecord`, `scoutAllocTotal`, `scoutGroupOf`, `buildScoutErrorRanges`, `ageCoef`, `decayAccel`, `decayAt`, `createEmptySeasonRecord`, `normalizeTeamId`, `pickWeightedRng`, `genKoreanName`, `randomName`, `generatePitches`, `generatePlayer`, `initGMGameContext`
- **const**: `api`, `SALARY_SCALE`, `BUDGET_SCALE`, `WAR_VALUE_MANWON`, `GROWTH_BY_DIFFICULTY`, `GROWTH`, `P_KEYS`, `B_KEYS`, `LABEL`, `PITCHES`, `POSITIONS`, `COACH_TRAITS`, `DECAY`, `DECAYP`, `KBO_TEAM_META`, `clamp`, `pick`, `randInt`, `SCOUT_EXACT_PCT`, `SCOUT_ALLOC_KEYS`, `hashCode`, `TEAM_ID_ALIASES`, `KOR_SUR_W`, `KOR_SUR_RARE`, `KOR_GIV`, `EXCLUDED_NAMES`, `JPN_SUR`, `JPN_GIV`, `TWN_SUR`, `TWN_GIV`, `WEST_FIRST`, `WEST_LAST`, `SECONDARY_PITCH_POOL`

### `src/gm-match-sim.js`  (975줄 · `KBO_GM.*`)

- **function**: `buildMatchLineup`, `lgAdaptMul`, `posFamOf`, `applyPositionFamGrowth`, `createBatterBox`, `createPitcherBox`, `isSaveSituation`, `maybeChangePitcher`, `resolvePlateAppearance`, `simulateMatch`
- **const**: `simApi`, `clamp`, `kmh`, `fmtIP`, `WEATHER_PRESETS`, `FIELD_POSITIONS`

### `src/gm-weekly-sim.js`  (1,847줄 · `KBO_GM.* + KBO_GM.WeeklySim`)

- **function**: `ensureAuditMetrics`, `updatePlayerMetrics`, `getRoundPairings`, `generateWeeklyKBOSchedule`, `calculateKBOStandings`, `finalizeInjuryRecovery`, `fixPositionCoverage`, `processWeeklyInjuriesAndFatigue`, `simulateQuickMatchForAudit`, `runKBOWeeklySim`, `runNPBWeeklySim`, `formatDraftProjectionLabel`, `runAmateurWeeklySim`, `runFuturesWeeklySim`, `advanceOneWeek`
- **const**: `weeklyApi`, `clamp`, `randInt`, `pick`, `INJURY_CATALOG`, `MAJOR_INJURY_CATALOG`, `ensureAuditState`, `AMATEUR_TOURNAMENTS`, `COVERAGE_POSITIONS`

### `src/gm-storage.js`  (649줄 · `KBO_GM.Storage`)

- **function**: `getGMNamespace`, `toPlainSerializable`, `hydratePlayer`, `hydrateTeam`, `hydrateContext`, `buildSlotSummary`, `fallbackSaveSlot`, `fallbackLoadSlot`, `fallbackGetSaveList`, `fallbackDeleteSlot`, `initDB`, `saveGame`, `loadGame`, `getSaveList`, `deleteSave`, `saveCareerLog`, `getCareerLogs`
- **const**: `storageModule`, `DB_NAME`, `DB_VERSION`, `STORE_SAVES`, `STORE_LOGS`, `LS_SAVE_PREFIX`, `LS_LOG_KEY`, `memorySaves`
- **let**: `memoryLogs`, `memoryLogAutoId`, `dbInstance`, `useFallbackMode`

### `src/gm-draft.js`  (1,037줄 · `KBO_GM.Draft`)

- **function**: `getDraftPolicy`, `setDraftPolicy`, `policyBonus`, `getDraftOrder`, `getTeamShortName`, `getPickOwnerTeamId`, `calculateSigningBonus`, `analyzeTeamNeeds`, `evaluateProspectForTeam`, `isProspectDraftEligible`, `getRecommendedPicks`, `executeSinglePick`, `initDraftSession`, `runDraftRound`, `signUndraftedProspect`, `ensureDevSigningPool`, `signDevPlayer`, `selfCheckDevSigningPool`, `buildDraftSummaryReport`, `dayDiff`, `ensureYouthViewingState`, `getYouthViewingEvents`, `attendYouthEvent`, `prepareUserDraftTurn`, `runDelegatedRounds`, `runFullDraft`
- **const**: `draftModule`, `clamp`, `TOTAL_ROUNDS`, `DELEGATE_FROM_ROUND`, `DRAFT_POLICY_OPTIONS`, `POS_GROUP_OF`, `ROUND_BONUS_TABLE`, `TARGET_POS_DEPTH`, `MASCOT_FALLBACK_MAP`, `DEV_SIGNING_POOL_MIN`, `YOUTH_VIEWING_LIMIT`, `YOUTH_VIEWING_WINDOW_DAYS`, `YOUTH_EVENTS`

### `src/gm-offseason.js`  (3,498줄 · `KBO_GM.Offseason + KBO_GM.FA`)

- **function**: `calculateFairSalary`, `getStoveSeasonKey`, `nextDecrementingRenewalKey`, `contractYearsFor`, `markStoveStep`, `isStoveStepDone`, `computeFAServiceCredit`, `claimUniqueNumber`, `accrueFAYearCredit`, `calculateHoldoutAllowance`, `processMonthlyAllowances`, `processSalaryRenewals`, `processArbitrationHearings`, `get3YearAverageSalaryManwon`, `convertProspectToManwonValue`, `calculateCompensationPenalty`, `hasActiveNonFA`, `isMultiYearLocked`, `summarizeArbitrationCases`, `makeArbitrationCase`, `determineGrade`, `calculateTargetValuation`, `breakdownContract`, `evaluateOfferAcceptance`, `evaluateFAPlayerMarketProfile`, `addDaysToDate`, `declareEligibleFAPlayers`, `getFAMarketPhaseStatus`, `autoOpenFAMarketIfDue`, `applyVeteranFADemandDecay`, `faSignLimitFromMarketSize`, `countUserFASignsThisStove`, `advanceToOpenFAMarket`, `filterAndGroupFAPlayers`, `negotiateFAPlayerDirect`, `executeFACompensation`, `runFAMarketSession`, `getRecommendedForeignCandidates`, `evaluateForeignPlayerRenewalMarket`, `negotiateSingleForeignPlayer`, `getNpbCandidateReport`, `signNpbFreeAgent`, `entryRegLimit`, `getForeignCapLimit`, `processForeignPlayerContracts`
- **const**: `offseasonModule`, `clamp`, `round100`, `MIN_SALARY`, `minSalaryOf`, `CAREER_SALARY_UNIT`, `FA_GRADE_RULES`, `WAR_UNIT_VALUE_MANWON`, `GRADE_PREMIUM_FACTORS`, `FA_MODULE`, `FA_PRIORITY_DAYS`, `UPPER_LEAGUE_SUITORS`

### `src/gm-spring-camp.js`  (1,344줄 · `KBO_GM.SpringCamp`)

- **function**: `retiredLeaderCandidates`, `runSpringCamp`, `getCoachingCandidates`, `coachRoll`, `findStaffTeam`, `getCoachSlotCandidates`, `appointCoachToSlot`, `selfCheckCoachAppoint`, `selfCheckCoachTraits`, `manageCoachingStaff`, `setupOwnerExpectations`, `finalizeOffseasonAndStartSeason`
- **const**: `springModule`, `clamp`, `randInt`, `pick`, `round100`, `CAMP_LOCATIONS`, `MANAGER_STYLES`, `MANAGER_CANDIDATES`, `PITCHING_COACH_CANDIDATES`, `HITTING_COACH_CANDIDATES`, `TEAM_OWNER_ARCHETYPE`, `LEARNABLE_PITCHES`, `COACH_CAND_SURNAMES`, `COACH_CAND_GIVENS`, `COACH_ROLE_FLAVOR`

### `src/gm-extensions.js`  (6,276줄 · `KBO_GM.Extensions`)

- **function**: `getGM`, `ensureAuditMetrics`, `preparePostseasonRotation`, `applyPostseasonRoster`, `simulatePostseasonSeries`, `runPostseasonTournament`, `entryRegLimit`, `isBiennialDraftYear`, `buildTeam35ManProtection`, `getSecondaryDraftExposedCandidates`, `runBiennialSecondaryDraft`, `accumulateFAServiceDays`, `processSecondaryDraftObligations`, `assignInitialMilitaryStatus`, `ensurePlayerMilitaryStatus`, `getEligibleSangmuCandidates`, `enlistPlayerToSangmu`, `processDailyMilitaryService`, `autoManageDecemberSangmuEnlistment`, `ensureTeamFacilities`, `getTeamFacilityEffects`, `getScoutDispatchCap`, `upgradeTeamFacility`, `getNonFAExtensionCandidates`, `offerNonFAMultiYearExtension`, `getTop40DomesticPayroll`, `cbtGrowFrom`, `getSalaryCapLimit`, `getSalaryCapFloor`, `countPriorOverCapStreak`, `evaluateLuxuryTaxAndPenalties`, `isPostingWindowOpen`, `getPostingQualification`, `getMLBPostingCandidates`, `runAIPostingDecisions`, `executeMLBPosting`, `remodelHomePark`, `setPlayerFuturesTraining`, `autoAssignFuturesTraining`, `ensurePlayerMorale`, `updateWeeklyTeamMorale`, `getMoraleIssuePlayers`, `resolvePlayerMoraleIssue`, `ensureCustomProtectionStore`, `isFAProtectionExcluded`, `isFAAutoProtected`, `autoFillProtectedPlayers`, `getTeamProtectionState`, `toggleProtectedPlayer`, `ensureManagerConflictState`, `applyTeamMoraleDelta`, `evaluateConflictCrisis`, `triggerProtectionMandate`, `resolveProtectionMandate`, `checkManagerTradeVeto`, `resolveTradeVeto`, `expireStaleTradeDirectives`, `generateMidseasonTradeDirective`, `fulfillTradeDirective`, `resolveTradeDirectiveAction`, `resolveBoardHearing`, `fireManagerWithSeverance`, `ensureRealisticGMState`, `setManagerArchetype`, `checkPlayerUsageRefusal`, `resolveUsageRefusalDilemma`, `negotiateMultiIssueSalary`, `isArbitrationDecidedThisYear`, `runSalaryArbitrationHearing`, `getPreemptiveFABumpCandidates`, `applyPreemptiveFASalaryBump`, `evaluateDeadlineMarketStances`, `getCurrentDeadlineProposals`, `generateDeadlineTradeProposals`, `executeDeadlineStanceDeal`, `evaluateSquadRebellion`, `handleRebellionMediaResponse`, `generateDailyBriefing`, `getTodayTasks`, `getTodaysTasks`, `checkMustDoBlocking`, `executeAssistantQuickAction`, `isConflictFamilyEvent`, `pruneStaleConflictEvents`, `runWiringAudit1000`, `isNationalTeamTournamentDay`, `selectNationalTeamSquad`, `awardNationalTeamPoints`, `runNationalTeamTournament`
- **const**: `extModule`, `clamp`, `round100`, `randInt`, `pick`, `POSTSEASON_POOL_MANWON`, `psShare`, `POSTSEASON_REWARDS`, `SECONDARY_DRAFT_FEES`, `SANGMU_SERVICE_DAYS`, `SANGMU_MAX_PER_TEAM`, `FACILITY_SPECS`, `KBO_SALARY_CAP_LIMIT`, `CBT_CAP_BY_YEAR`, `SALARY_CAP_RATIO`, `LUXURY_TAX_TIERS`, `SALARY_CAP_FLOOR_LIMIT`, `CBT_FLOOR_BY_YEAR`, `MLB_DESTINATION_TEAMS`, `POSTING_MIN_OVR`, `POSTING_ELITE_STAT`, `POSTING_MAX_AGE`, `POSTING_MIN_SEASONS`, `POSTING_MAX_OFFERS`, `POSTING_WINDOW`, `STAT_LABEL_KO`, `PARK_REMODEL_PRESETS`, `FUTURES_TRAINING_PROGRAMS`, `PROTECTION_MODE_LIMITS`, `REPLACEMENT_MANAGER_CANDIDATES`, `MANAGER_ARCHETYPES`, `SALARY_AGENDA_OPTIONS`, `ManagerConflict`, `RealisticGM`, `Assistant`, `CONFLICT_EVENT_TYPES`, `Auditor`, `Advanced`, `NT_SQUAD_SIZE`, `NATIONAL_TOURNAMENTS`, `NT_BANNED_TYPES`

### `src/gm-setup.js`  (6,426줄 · `KBO_GM.Setup + KBO_GM.Rules`)

- **function**: `getFanRatioTarget`, `resolveTeamId`, `createGMProfile`, `createInitialGMContract`, `evaluateGMContractRenewal`, `parseDateISO`, `formatDateISO`, `formatKoreanDate`, `isSeptemberThirdWeekDraft`, `canPickRookieDraftNow`, `canPlayPostseasonNow`, `canPickSecondaryDraftNow`, `getSeasonPhaseByDate`, `getShortTeamMascot`, `formatHandedness`, `dispatchAmateurScouts`, `applyDailyScoutProgress`, `getPerceivedPotential`, `inspectProspectReport`, `getEntryLimits`, `trimEntryRoster`, `ilRemainingDays`, `rehabLockReason`, `daysBetweenISO`, `registerInjuredList`, `extendInjuredList`, `setRehabList`, `movePlayerEntryWithForeignRule`, `reassignUtilitySet`, `convertPlayerRole`, `selfCheckConvertPlayerRole`, `releaseForeignPlayer`, `getEligibleRehabForeignPlayers`, `resolve6WkRight`, `signSixWeekReplacementForeigner`, `resolveReturnedForeignPlayer`, `executePlayerTrade`, `previewBudgetRequestOdds`, `requestBudgetIncrease`, `getRosterReleaseStatus`, `isWaiverWindowDate`, `runWaiverClaims`, `archiveReleasedPoolExit`, `releaseDomesticPlayer`, `autoTrimRosterForDraftees`, `getFocusTrainPlayers`, `setFocusTraining`, `setLineupRole`, `setBullpenRole`, `calcSinglePlayerTradeValue`, `checkKBOTradeDeadline`, `startSpringCampSchedule`, `evaluateTradePackage`, `autoBalanceTradePackage`, `executePackageTrade`, `getAsianQuarterCandidates`, `signAsianQuarterPlayer`, `runExhibitionWeekLocal`, `advanceDays`, `advanceOneDay`, `advanceSevenDays`, `applyRosterNameSeed2026`, `coachSalaryOf`, `applyCoachingStaffSeed`, `apply2026RealRoster`, `generateName`, `buildPitchArsenal`, `createPlayerWithTier`, `createGameContextSync`, `initNewGameSession`, `getSlotMetadataList`, `getTeam2024SetupMeta`, `auditLeagueInvariants`, `runSelfDiagnosticTest`, `run5YearSimulation`, `initGame`
- **const**: `setupModule`, `clamp`, `pick`, `randInt`, `round100`, `KBO_TEAM_2024_META`, `FAN_BASE_BY_TEAM`, `TEAM_ID_LOOKUP`, `GM_TRAITS`, `DRAFT_SCHEDULE_CONFIG`, `POSTSEASON_SCHEDULE_CONFIG`, `SECONDARY_DRAFT_SCHEDULE_CONFIG`, `KOREAN_INDEPENDENT_CLUBS`, `TEAM_MASCOT_MAP`, `ENTRY_LIMITS`, `ENTRY_SECOND_HALF_MD`, `ENTRY_EXPANDED_MD`, `REREGISTER_LOCK_DAYS`, `IL_RULES`, `PITCHER_ROLE_LABELS`, `PITCHER_ROLES`, `BATTER_POSITIONS`, `POS_UTILITY`, `BUDGET_REQUEST_TIERS`, `WAIVER_TRANSFER_FEE`, `WAIVER_RELOCATION_FEE`, `TRADE_RELOCATION_FEE`, `FOCUS_TRAIN_MAX`, `LINEUP_ROLE_LABELS`, `BULLPEN_ROLE_LABELS`, `DRAFT_PICK_TRADE_VALUES`, `TRADE_NEED_BONUS_MANWON`, `TRADE_NEGOTIATOR_BONUS_MANWON`, `TRADE_TOLERANCE_MIN_MANWON`, `TRADE_TOLERANCE_RATIO`, `SECONDARY_PITCH_POOL`, `ROSTER_1G_TEMPLATE`, `ROSTER_2G_TEMPLATE`, `ROSTER_DEV_TEMPLATE`, `KBO_2026_REAL_ROSTER`, `ROSTER_NAME_SEED_2026`, `COACHING_STAFF_SEED`, `STANDARD_SLOTS`, `TestRunner`

### `src/gm-economy.js`  (651줄 · `KBO_GM.Economy`)

- **function**: `getMediaRightsPerTeam`, `isMediaRightsRenewalYear`, `getDifficulty`, `presetForTeam`, `availableBudget`, `canAfford`, `ensureFinance`, `initDifficulty`, `getLeagueAveragePayroll`, `computeSeasonSubsidy`, `settleWeeklyFinance`, `payMediaRightsInstallment`, `nextMediaInstallmentDate`, `selfCheckMediaRights`, `closeSeasonBooks`, `computeNewSeasonBudget`, `getFinanceSummary`, `gmAIGM`, `marketGroupOf`, `teamPlayersAll`, `ensureMarketCaches`, `deadlineHeat`, `rebuildProspectPremium`, `marketValueMultiplier`, `marketStatusText`
- **const**: `economyModule`, `clamp`, `round100`, `DIFFICULTY_PRESETS`, `SUBSIDY_MULT_TOP`, `SUBSIDY_MULT_STEP`, `SUBSIDY_FLOOR`, `MAX_DEFICIT_CARRY`, `WEEKLY_REVENUE_BASE`, `WEEKLY_REVENUE_PER_FAN`, `WEEKLY_REVENUE_PER_WIN`, `WEEKLY_OPERATING_COST`, `STADIUM_CAPACITY`, `MEDIA_RIGHTS_BASE`, `MEDIA_RIGHTS_RENEWED`, `MEDIA_RIGHTS_RENEWAL_STEP`, `MEDIA_INSTALLMENT_DATES`, `MD_SEASON`, `TICKET_PRICE`, `TICKET_POLICY`, `HOME_GAMES_PER_WEEK`, `OPERATING_SEASON`, `WEEKS_REGULAR`, `BUDGET_MIN`, `BUDGET_MAX`, `MARKET_GROUPS`, `MARKET_GROUP_LABEL`, `PSI_MIN`, `PSI_MAX`, `PSI_EMA_NEW`

### `src/gm-nonfa.js`  (513줄 · `KBO_GM.NonFA`)

- **function**: `gm`, `upcomingSeasonYear`, `yearsToFA`, `hasActiveContract`, `hasRecentMajorInjury`, `teamTenure`, `isEligible`, `desiredYears`, `computeDemand`, `evaluateOffer`, `buildSchedule`, `previewSchedule`, `getReleasedMarket`, `signReleasedPlayer`, `signContract`, `getCandidates`, `processSeasonTransition`, `getFranchiseEligible`, `setFranchisePlayer`, `capSalaryOf`, `runAIExtensions`
- **const**: `nonFaModule`, `clamp`, `round100`, `eok`, `MIN_YEARS`, `MAX_YEARS`, `OPTION_WAR_THRESHOLD`, `STRUCTURES`, `FRANCHISE_MIN_SEASONS`

### `src/gm-retro.js`  (475줄 · `KBO_GM.Retro`)

- **function**: `teamPlayers`, `warOf`, `takeRosterSnapshot`, `canTradeThisSeason`, `recordTrade`, `warSince`, `refreshDaily`, `buildTradeLedgerSummary`, `buildDraftClassSummary`, `buildOwnerSupportSummary`, `findPlayerAnywhere`, `buildYearSettlement`, `buildSeasonRetrospective`
- **const**: `retroModule`, `MAX_STORED_REPORTS`, `ROUTE_LABEL`, `r1`, `TRADE_SEASON_CAP`, `ledgerSides`

### `src/gm-legacy.js`  (792줄 · `KBO_GM.Legacy`)

- **function**: `careerTotals`, `ensureLegacyState`, `awardsSummaryOf`, `seasonAwardRows`, `computeSeasonAwards`, `buildAwardsNotice`, `computeGoldenGlove`, `computeDefenseAward`, `checkMilestones`, `maybeRenamePlayers`, `archiveDepartures`, `buildRetirementNotice`, `collectCareerRows`
- **const**: `legacyModule`, `RETIRED_ARCHIVE_CAP`, `RETIRE_HISTORY_CAP`, `LEGEND_WAR`, `QUAL_PA`, `QUAL_IP`, `GG_POSITIONS`, `GG_FIELD_INN`, `GG_DH_PA`, `KDA_POSITIONS`, `KDA_P_IP`, `KDA_C_INN`, `KDA_FIELD_INN`, `KDA_UTIL_INN`, `AWARD_TITLES`, `TITLE_LABEL`, `MILESTONE_CATALOG`, `MILESTONE_HISTORY_CAP`, `RENAME_CHANCE`, `RENAME_LIMIT`, `RENAME_HISTORY_CAP`, `splitKoreanName`, `emptyRec`, `hasActivity`

### `src/gm-balance.js`  (316줄 · `KBO_GM.Balance`)

- **function**: `spearman`, `snapshotSeason`, `runOnce`, `summarize`, `runBalanceCheck`, `computeLeagueStats`, `runValidationSuite`
- **const**: `balanceModule`, `KBO_REFERENCE`, `eok`, `isDomestic`, `maxStat`, `nextTick`

### `src/gm-frontoffice.js`  (708줄 · `KBO_GM.FrontOffice`)

- **function**: `gm`, `getUpcomingCalendar`, `getStovePhases`, `isStovePeriod`, `buildAllStarGame`, `buildStoveRumors`, `stoveRumorWeekKey`, `pickStoveRumorForWeek`, `addDays`, `ensureFOState`, `isSnoozed`, `snooze`, `buildWatchlist`, `seasonalAdvice`, `organizeBriefing`, `seededRoll`, `addPeriod`, `penaltyText`, `applyDiscipline`, `consumeDisciplineGame`, `processDailyDiscipline`, `isPlayerSuspended`
- **const**: `foModule`, `dayDiff`, `NEED_LABEL`, `ONE_OFF_TASKS`, `SNOOZE_DAYS`, `DISCIPLINE_RULES`, `INCIDENT_DAILY_CHANCE`, `INCIDENT_WEIGHTS`

### `src/gm-dept-heads.js`  (1,029줄 · `KBO_GM.DeptHeads`)

- **function**: `gm`, `seededRoll`, `getDelegationPolicy`, `setDelegationPolicy`, `approveEscalatedTask`, `rejectEscalatedTask`, `ownerArchetype`, `ensureFrontOffice`, `handledList`, `isHandled`, `markHandled`, `handledIdsFor`, `applyHandledSideEffects`, `refreshCandidates`, `getHeads`, `appointHead`, `dismissHead`, `buildAppointTask`, `autoAppointDefaults`, `buildTeamStateAdvice`, `riskFlags`, `escalationReason`, `salaryPolicyFor`, `contractDiscountFor`, `ownerApproval`, `tradePlayerValue`, `adviseTradeOffers`, `deptRows`, `getDeptReport`, `stripTitle`, `buildReportEntry`, `autoFillOpenHeads`, `runDelegatedWeek`, `getDeptReports`, `selfCheck`
- **const**: `dhModule`, `clamp`, `DEPTS`, `DEPT_META`, `AUTO_IDS`, `DISMISS_RATE`, `DISMISS_TRUST`, `SKILL_MIN`, `SKILL_SPAN`, `SURNAMES`, `GIVEN`, `STATE_ADVICE`, `ESCALATION_RULES`, `CONTRACT_APPROVAL_THRESHOLD`, `REPORT_CAP`

### `src/gm-ai-gm.js`  (640줄 · `— (전역 노출 없음)`)

- **function**: `groupOfPos`, `ensureSeasonObjectives`, `groupBestOvr`, `teamNeeds`, `sellList`, `tradesThisYearByTeam`, `movePlayerOut`, `movePlayerIn`, `executeTeamTrade`, `monthlyTradeTarget`, `attemptLeagueTrade`, `activeUserOffer`, `maybeGenerateUserOffer`, `resolveUserOffer`, `runWeeklyLeagueActivity`, `nextFAWindowEnd`, `reactionStrength`, `reactionEventFromPlayers`, `registerUserActionReaction`, `reactionOverpayFor`, `consumeReaction`, `activeReactions`
- **const**: `mod`, `clamp`, `AI_TRADE_CAP`, `ALL_GROUPS`, `isForeign`, `healthy`, `playerVal`, `marketHeat`, `prospectPremium`, `REACT_MIN_STRENGTH`, `REACT_MAX_TEAMS`, `REACT_BUDGET_FULL`, `REACT_ASYM_DAMP`

### `src/gm-ui.js`  (12,174줄 · `KBO_GM.UI`)

- **function**: `deepLinkAttrs`, `renderTradeHistoryLogHtml`, `renderOfferListHtml`, `toEokNum`, `fromEokInput`, `fmtMoney`, `statusLabel`, `fmtHand`, `fmtMascot`, `sameList`, `findAreaSub`, `currentAreaSub`, `resolveTaskTarget`, `navigateTo`, `renderAreaNav`, `renderStovePhaseStrip`, `alignNumericColumns`, `stripTitleDecor`, `pushNotif`, `showToast`, `recordUnexpectedError`, `renderNotifBadge`, `showMoment`, `showUsageRefusalModal`, `firedEndingPayload`, `showFiredEnding`, `openingCrossed`, `openingMomentPayload`, `yearSettlementMomentPayload`, `draftDayMomentPayload`, `faDeadlineMomentPayload`, `championMomentPayload`, `openNotifInbox`, `openFeatureSearch`, `renderFeatureSearchResults`, `applyTheme`, `toggleTheme`, `renderLobbySlots`, `renderCreateTeamGrid`, `openCreateGmForm`, `closeCreateGmForm`, `enterDashboardWithContext`, `returnToLobby`, `renderHeader`, `ddayBadge`, `renderTodaysTodoPanel`, `renderTodayReport`, `renderDeptReportStrip`, `renderDeptReportLog`, `renderOfficeTimeline`, `fmtRange`, `clamp`, `renderLeagueHealth`, `applyPennantSub`, `renderPennantTab`, `renderMilitaryServiceBox`, `renderFuturesTrainingBox`, `renderMyOfficeCards`, `futuresTrainingSelectHtml`, `renderRosterTab`, `renderDevSigningPanel`, `renderOffseasonTab`, `renderStoveDynamics`, `applyDraftFace`, `applyPanelFace`, `applySalaryFace`, `applyFaFace`, `applyForeignFace`, `applyFacilitiesFace`, `applyManagerFace`, `renderNonFaSubPanel`, `renderPostingSubPanel`, `renderProtectSubPanel`, `renderGmReportBox`, `renderDraft2SubPanel`, `renderYouthViewingBoxHtml`, `renderDraftPoolTableHtml`, `renderDraftMyPicksLogHtml`, `renderDraftSubPanel`, `salaryGapBarHtml`, `renderSalarySubPanel`, `faWindowOpenNow`, `renderFAProposalEval`, `renderFASubPanel`, `foreignReportSummary`, `addDaysISO`, `applyNpbScoutProgress`, `resolveForeignScoutRequests`, `renderLookupSubPanel`, `renderForeignSubPanel`, `renderTradeSubPanel`, `financeSparkHtml`, `openBudgetRequestModal`, `coachTraitText`, `openCoachAppointModal`, `renderCampSubPanel`, `campResultChartHtml`, `seasonMomentsHtml`, `renderSeasonRetroHtml`, `collectLeagueNews`, `renderLeagueNews`, `recordSortHeadHtml`, `buildNpbPoolHtml`, `buildAmateurRankingHtml`, `renderRecordsTab`, `renderStorageTab`, `openPlayerModal`, `openMatchBoxModal`, `openProtectionMandateModal`, `openTradeVetoModal`, `facilityLevelBandHtml`, `renderFacilitiesTab`, `buildManagerConflictTowerHtml`, `buildCoachStaffTableHtml`, `renderManagerTab`, `renderDeptHeadsPanel`, `openBalanceCheckModal`, `startBalanceCheck`, `renderBalanceResultHtml`, `renderNonFAContractSectionHtml`, `renderReleasedMarketHtml`, `openNonFANegotiationModal`, `runDelegatedDraftIfReady`, `runWiringAuditModal`, `syncRosterBlock`, `renderAll`, `buildEcho`, `archiveEcho`, `archiveBestWeek`, `archiveMilestones`, `renderEchoStrip`, `openEchoDecisionSheet`, `upcomingDeadlines`, `renderSimHints`, `stopPolicy`, `anyStopPolicyOn`, `evaluateStopConditions`, `renderStopPolicyPanel`, `gmNotes`, `addGmNote`, `renderGmNotes`, `runDelegatedWeekTasks`, `publishStoveRumor`, `notifyAiLeagueTrades`, `advanceDaysUI`, `advanceWeeks`, `bindModalA11y`, `tutorialEls`, `showTutorialStep`, `startTutorial`, `endTutorial`, `maybeStartTutorial`, `closeSystemMenu`, `bindFrontOfficeNav`, `bindEvents`, `bootGMDashboard`
- **const**: `GM`, `$`, `esc`, `STATUS_LABEL`, `STATE`, `AREAS`, `NUMERIC_CELL`, `LEADING_DECOR`, `EMOJI_RE`, `plainText`, `errorLog`, `FEATURE_SEARCH`, `PENNANT_SUBS`, `DRAFT_FACES`, `SALARY_FACES`, `FA_FACES`, `FOREIGN_FACES`, `FACILITIES_FACES`, `MANAGER_FACES`, `evs`, `statusLabel`, `lastSeen`, `releaseActionBox`, `LOOKUP_POS_OPTIONS`, `lookupPosMatch`, `ECHO_TARGET`, `ECHO_ARCHIVE_CAP`, `ECHO_MILESTONE_KEYWORDS`, `STOP_POLICY_DEFAULT`, `STOP_POLICY_META`, `TUTORIAL_STEPS`
- **let**: `toastTimer`, `createTargetSlotId`, `createSelectedTrait`, `createSelectedDifficulty`, `createSelectedTeamId`, `balanceRunToken`, `modalReturnFocus`, `tutorialIdx`, `tutorialReturnFocus`
