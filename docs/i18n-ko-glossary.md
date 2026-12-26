# Korean (ko) UI glossary

Personal-fork patch (not intended for upstream). English keys, API values and logs stay unchanged; only visible UI text is translated. Anything not yet extracted falls back to English.

## Adding a screen
1. Create `src/i18n/locales/en/<ns>.json` and `src/i18n/locales/ko/<ns>.json`.
2. Register both in `src/i18n/messages.ts`.
3. In the (client) component: `const t = useTranslations("<ns>")`.
4. `npm run i18n:check` validates keys and placeholders.

Locale is stored in the `NEXT_LOCALE` cookie (no URL prefix); switch it with the language button in the header (or on the login page). Default is English.

## Terms
| English | 한국어 | Note |
|---|---|---|
| Repository | 저장소 | |
| Artifact | 아티팩트 | |
| Package | 패키지 | |
| Registry | 레지스트리 | |
| Format | 포맷 | package format (maven, npm …) stays as is |
| Build | 빌드 | |
| Staging | 스테이징 | |
| Promotion | 프로모션 | |
| Replication / Peer | 복제 / 피어 | |
| User / Group | 사용자 / 그룹 | |
| Service account | 서비스 계정 | |
| Access token | 액세스 토큰 | |
| Permission / Policy | 권한 / 정책 | |
| Vulnerability / CVE | 취약점 / CVE | CVE not translated |
| Scan | 스캔 | |
| Quality gate | 품질 게이트 | |
| Acknowledge | 확인 처리 | finding acknowledgement |
| Exception | 예외 | |
| Webhook / Plugin | 웹훅 / 플러그인 | |
| Audit log | 감사 로그 | |
| Storage | 스토리지 | |
| Sign in / Sign out | 로그인 / 로그아웃 | |
| Username / Password | 사용자 이름 / 비밀번호 | |

Style: 합니다/하세요 polite form, no trailing period on short labels, keep product names (Artifact Keeper, SSO, OIDC, LDAP, SBOM, MCP) in Latin script.
