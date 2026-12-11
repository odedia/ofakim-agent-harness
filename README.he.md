# איך זה עובד באמת? בונים סוכן AI מאפס

[English](README.md) | **עברית**

מצגת עם הדגמות חיות מתוך ההרצאה במיטאפ אופקים. בכל שקף מוסיפים לסוכן אבן בניין אחת, ופאנל "מתחת למכסה" מראה בדיוק מה קורה בפנים: חלון ההקשר, כל סיבוב בלולאת הסוכן, ה-JSON שנשלח למודל, והתעבורה הגולמית של MCP.

אבני הבניין, לפי הסדר: LLM ← Reasoning ← זיכרון שיחה ← זיכרון ארוך ← Tools ← לולאת הסוכן ← MCP ← RAG ← AGENTS.md ← Skills ← Skills שמגיעים משרת MCP ← אדם בלולאה. בגמר הסוכן מתכנן את המיטאפ הבא לפי מה שהקהל שלח מהטלפון, ומפרסם עמוד.

כתוב ב-Java עם Spring Boot ו-Spring AI, מול OpenAI. המצגת עצמה היא HTML, CSS ו-JavaScript רגילים, בלי build.

## מה צריך

- **JDK 21 ומעלה.** במק: `brew install openjdk`. ב-Windows וב-Linux: כל הפצה של JDK 21+.
- **מפתח API של OpenAI** ([platform.openai.com](https://platform.openai.com/api-keys)). ריצה מלאה של הגמר עולה בערך 25 אלף טוקנים, כלומר סנטים בודדים.
- **git.**

לא צריך להתקין Maven: הפרויקט מגיע עם `mvnw`, שמוריד אותו לבד.

## הרצה

```bash
git clone https://github.com/odedia/ofakim-agent-harness.git
cd ofakim-agent-harness
export OPENAI_API_KEY=sk-...
./run.sh
```

ב-Windows (PowerShell):

```powershell
$env:OPENAI_API_KEY = "sk-..."
.\mvnw.cmd spring-boot:run
```

ההרצה הראשונה לוקחת דקה או שתיים (הורדת תלויות). כשמופיע `Started App`, פותחים בדפדפן:

**http://localhost:8090**

על המחשב שלכם לא צריך סיסמה. בהרצה הראשונה של שקף ה-RAG, המסמכים עוברים embedding פעם אחת ונשמרים ב-cache.

## איך משתמשים

| מקש | פעולה |
|---|---|
| ← / PageDown / רווח | השקף הבא (שלט מצגות עובד גם כשמקלידים) |
| → / PageUp | השקף הקודם |
| N | הערות המרצה: מה להגיד ומה לעשות בכל שקף |
| A | פאנל ניהול: חיבור MCP, הגשות לדוגמה, איפוס |
| F | מסך מלא |

- **סרטוני ההסבר** (🎬) מתקדמים צעד אחרי צעד: כל לחיצה מתקדמת חלק אחד, PageUp חוזר אחורה. הכפתור ⏯ מעביר לניגון רציף.
- **בשקפי ההדגמה** יש למעלה "צ'יפים" שמדליקים ומכבים אבני בניין (זיכרון, Tools, MCP, RAG…). בצד יש לשוניות: חלון ההקשר, הלולאה, מה נשלח למודל, ו-MCP על החוט.
- **לגמר צריך הגשות.** פתחו את http://localhost:8090/join ושלחו כמה נושאים, או לחצו A ← "הגשות לדוגמה".
- **איפוס:** A ← "איפוס" מנקה זיכרון, שיחות ועמודים שפורסמו.

## לשתף עם טלפונים (לא חובה)

כדי שאנשים אחרים יסרקו QR ויגישו מהטלפון, צריך כתובת ציבורית. הדרך הכי מהירה היא Cloudflare quick tunnel, בחינם ובלי חשבון:

```bash
brew install cloudflared      # או מ-https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
export DEMO_USER=presenter
export DEMO_PASSWORD='סיסמה-טובה'
./run.sh                      # בטרמינל אחד
./tunnel.sh                   # בטרמינל שני: מדפיס כתובת https://xxxx.trycloudflare.com
```

דרך הכתובת הציבורית המצגת דורשת שם משתמש וסיסמה, כי כל קריאה למודל עולה כסף על המפתח שלכם. בלי סיסמה, ה-QR יפנה רק למה שפתוח לכולם: `/join` (טופס ההגשה) ו-`/p/...` (עמודים שהסוכן פרסם). אם לא הגדרתם `DEMO_PASSWORD`, הסיסמה היא המפתח שהאפליקציה מדפיסה בעלייה.

## טלגרם (לא חובה)

בגמר הסוכן יכול לפרסם הודעה בערוץ או בקבוצה בטלגרם, תמיד רק אחרי אישור ידני.

1. בטלגרם: @BotFather ← `/newbot` ← מעתיקים את הטוקן.
2. מוסיפים את הבוט לערוץ או לקבוצה, עם הרשאה לשלוח הודעות.
3. יוצרים את הקובץ `workspace/data/telegram.properties` (הוא לא נכנס ל-git):
   ```
   token=<הטוקן מ-BotFather>
   chat=@שם_הערוץ
   channelUrl=https://t.me/שם_הערוץ
   ```

ברירת המחדל היא **מצב חזרה**: שום דבר לא נשלח באמת, רק רואים את ההודעה. כדי לשלוח באמת: A ← "טלגרם: LIVE".

## משתני סביבה

| משתנה | ברירת מחדל | מה זה |
|---|---|---|
| `OPENAI_API_KEY` | (חובה) | המפתח ל-OpenAI |
| `AGENT_MODEL` | `gpt-5.4-mini` | המודל של הסוכן |
| `BASICS_MODEL` | `gpt-4.1-mini` | המודל של משחק הטוקנים (צריך logprobs) |
| `EMBEDDING_MODEL` | `text-embedding-3-large` | ל-RAG. הגדול טוב בהרבה בעברית |
| `REASONING_EFFORT` | `none` | כמה הסוכן "חושב". `none` מהיר על הבמה |
| `PUBLIC_URL` | נלמד מהבקשה הראשונה דרך הטאנל | הכתובת שמופיעה ב-QR |
| `DEMO_USER` / `DEMO_PASSWORD` | `presenter` / המפתח המודפס | ההתחברות דרך כתובת ציבורית |

## איפה כל רעיון נמצא בקוד

הכל תחת `src/main/java/dev/ofakim/harness/`:

| רעיון | קובץ |
|---|---|
| לולאת הסוכן: בניית ההקשר, Tools, לולאת ה-`while`, אישורים | `core/Harness.java` |
| Tools (`@Tool`): מזג אוויר, חגים, שעה | `tools/LocalTools.java` |
| זיכרון שיחה / זיכרון ארוך | `memory/SessionStore.java`, `memory/LongTermMemory.java` |
| RAG: חלוקה, embedding, דמיון קוסינוס, מפת המשמעות | `rag/KnowledgeBase.java` |
| Skills ו-`load_skill` | `skills/SkillRegistry.java`, `skills/SkillTools.java` |
| שרת MCP (`@McpTool`) | `community/CommunityTools.java` |
| Skills מעל MCP, צד השרת (SEP-2640) | `community/CommunitySkills.java`, `community/McpGatewayFilter.java` |
| Skills מעל MCP, צד הלקוח, עם בדיקת sha256 | `mcp/McpSkillsClient.java` |
| לקוח MCP ← Tools של Spring AI | `mcp/McpConnection.java` |
| אדם בלולאה (`ask_user`, אישור) | `core/AskUserTool.java`, `core/Approvals.java` |
| טלגרם, עם ההגנות בקוד | `community/Telegram.java` |
| השקפים "מה זה LLM" | `web/LlmBasicsController.java` |

הקבצים של הסוכן עצמו נמצאים ב-`workspace/`: `AGENTS.md`, `memory/MEMORY.md`, `skills/` (Skills מקומיים), `community-skills/` (Skills ששרת ה-MCP מגיש), ו-`docs/` (מאגר הידע של ה-RAG). המסמכים ב-`docs/` הם נתוני דמו: שנו אותם לקהילה שלכם.

כמה הערות:
- שרת ה-MCP רץ באותה אפליקציה, על `/mcp` (stateless streamable HTTP). ה-Harness מתחבר אליו ב-HTTP אמיתי, כמו לכל שרת מרוחק. אפשר לחבר אליו גם את Claude Desktop או כל לקוח MCP אחר.
- ה-SDK של MCP ל-Java עוד לא תומך בהרחבת ה-Skills, אז `McpGatewayFilter` מוסיף את `skills/list` ו-`skills/get` בעצמו.
- מה שנוצר בזמן ריצה (הגשות, סיסמאות, טוקן טלגרם, cache) נשמר ב-`workspace/data/`, שלא נכנס ל-git.

## 🤖 פרומפט לסוכן ה-AI שלכם

לא בא לכם להתעסק? העתיקו את זה ל-Claude Code, Codex, Cursor או כל סוכן קוד אחר:

```text
I want to run a demo project on this computer: a Hebrew slide deck with a live AI agent,
written in Java (Spring Boot + Spring AI). Repo: https://github.com/odedia/ofakim-agent-harness

Please:
1. Clone the repo into a folder of your choice and read README.md.
2. Check that JDK 21 or newer is installed (java -version). If it isn't, tell me which
   command you'd use to install it for my OS, and ask me before installing anything.
3. Check that OPENAI_API_KEY is set in my environment. If it isn't, ask me to set it
   myself in my terminal. Never ask me to paste the key into the chat, and never write
   it into a file in the repo.
4. Start the app with ./run.sh (on Windows: mvnw.cmd spring-boot:run), in the background,
   and wait until the log says "Started App".
5. Open http://localhost:8090 for me, or tell me to open it.
6. Explain briefly how to move between slides (PageDown / arrows, N for speaker notes,
   A for the admin panel), and that the finale needs a few submissions from
   http://localhost:8090/join or the "sample submissions" button in the admin panel.
7. Then give me a short tour of the code: where the agent loop is (core/Harness.java),
   and how Tools, memory, RAG, MCP and Skills are added on top of it.

Don't change any code unless I ask. If something fails, show me the error and
suggest a fix before applying it.
```

## רישיון וקרדיטים

נבנה להרצאה "איך זה עובד באמת? בונים סוכן AI מאפס" במיטאפ אופקים, על ידי עודד. מופץ ברישיון [Apache 2.0](LICENSE).
