# GildedInvite

**English** | [简体中文](README.md)

> A self-hosted WeChat Mini Program for wedding invitations and RSVP

A self-hostable WeChat wedding invitation and guest RSVP system: **native WeChat Mini Program + Tencent Cloud CloudBase cloud functions (Node.js 24) + PG document database + private cloud storage**. A single Mini Program can manage multiple templates and multiple weddings; friends and family read the invitation directly from a shared card, couples claim their own wedding with a one-time binding code, and administrators edit content, open sharing, approve bindings, and review RSVPs all inside the Mini Program.

![Demo illustration: Plum Branches Under the Moon (fictional artwork generated from scratch by a repository script; not a real photo, and not a screenshot of the live app)](cloudfunctions/wedding/seed/cover.jpg)

> The image above is a demo illustration drawn from scratch with Pillow by `scripts/generate-demo-art.py`; it is labeled 「示例插画 · 非真实照片」 (Sample illustration · not a real photo). This repository contains no real wedding materials, no photos of real people, and no screenshots of the live app.

## Origin and Current Status

When a friend got married, the author found that most commercial digital invitations on the market charge per template or per copy, and their features and styles are not necessarily a good fit; it was also hard to find an existing project on GitHub that matched a Chinese aesthetic, could be self-hosted, and could manage multiple weddings and RSVPs at the same time. So the author built GildedInvite (Chinese brand: 一纸鎏金): a native Mini Program that works as soon as it opens, CloudBase cloud functions and a PG document database to store templates, invitations, bindings, and RSVPs, and private cloud storage to keep group photos.

**The project has been released through the WeChat Mini Program review process and used for real wedding invitations** (this repository provides no live entry point and contains no production environment information). The current repository is a **sanitized, reusable version** prepared from the released version:

- The built-in demo data and the five demo illustrations are all fictional (see [Demo Data and Assets](#demo-data-and-assets));
- First-time setup, environment variables, administrator bootstrap, cloud function packaging, tests, and launch compliance documentation have been completed.

> This repository **does not include an overall project LICENSE**. Fonts, music, illustrations, and other assets each have their own sources and licenses; see [License and Credits](#license-and-credits). Read that section before redistributing anything.

## Feature Highlights

- **Multiple templates, multiple weddings**: Templates and invitations are stored independently. A template may contain only partial data; an invitation generated from a template is an independent snapshot, so later edits to the template do not affect invitations already generated. The same couple can generate several banquets (such as lunch and dinner) from the same template, with bindings and RSVPs for each event kept separate. Two color themes: cinnabar-and-gold (`wine`) and jade floral stationery (`jade`).
- **A tactile long-form invitation**: The cover's moon gate unfolds; calligraphy title and body text, banquet details, five photo slots (cover / arched window / side by side / holding hands / sign-off; when left empty, they are automatically replaced with a double-happiness character, patterns, or a pair of swallows), a wedding countdown and post-wedding wishes, the sign-off, add-to-phone-calendar, map navigation (GCJ-02) or copy-address, and the bride's and groom's left/right positions can be swapped.
- **Music, messages, and animation**: Background music loops, and messages are revealed line by line along a musical-phrase timeline; tap any line to jump playback to it, hide captions, or mute the audio (the preference is stored on the local device only). Tapping the cover plays a paper-turn sound effect. Photos and the sign-off fade in on scroll, while gold foil, red-thread highlights, edge lighting, and petals change with the rhythm of the music.
- **Open / pause sharing (private and controllable, but not guest-whitelist authentication)**: Invitations are private by default and cannot be read externally while not published; an administrator opens sharing only after confirming everything is correct; after pausing, the original card link can no longer read the invitation, and when sharing is resumed the original link works again. **Once published, anyone with the shared card, link, or QR code can read it**; the project does not implement access control by guest whitelist, phone number, or password. Changing the couple's names while there are not yet any bindings or RSVPs resets the random sharing identifier, so old cards do not point to a new wedding. Friend cards and Moments shares use the same random suffix; Moments single-page mode (scene `1154`) only shows the invitation and offers no RSVP or navigation.
- **Admin console (inside the Mini Program)**: For administrators, 「我的婚礼」 (My Wedding) becomes 「喜帖工作室」 (Invitation Studio), where templates, invitations, and pending applications can be managed. On the editor page you change banquet details, text, theme, and photos, preview, and then generate an invitation; on the management page you open / pause sharing, generate and forward binding codes and Mini Program codes, approve bindings, and view and delete RSVPs.
- **Couple binding codes and verification codes**: Administrators generate a 16-character binding code separately for the bride and the groom (single-use, expires after 24 hours, reissuing invalidates the old code, optionally accompanied by a Mini Program code). After a couple member enters the code and submits an application, they receive a 6-digit verification code to send to the administrator through their existing trusted private chat; the administrator verifies the person manually and enters the verification code to approve. Pending status expires after 24 hours; administrators cannot approve their own applications; the same WeChat account can hold only one role in the same wedding; each event is authorized independently, and an application can be rejected, revoked, unbound, or withdrawn by the couple member. There is no "first come, first served" administrator entry point.
- **RSVP**: Guests voluntarily provide a name, attendance intention, and party size (1–8 people, including themselves); each WeChat account keeps one RSVP per wedding, which can be edited or withdrawn; RSVPs stop being accepted at 00:00 Beijing time on the day after the wedding; administrators can delete inaccurate RSVPs per event. Couple members cannot see RSVPs while pending; once approved, they can see only RSVPs for their own event, and cannot delete them.
- **Privacy and security boundaries**: Clients have no direct read or write access to the database or storage; everything is validated through cloud functions. Cloud functions use the `WEDDING_APPID` environment variable to verify the caller's origin (every action except public reading via `view` must match); photos are stored in private storage and returned only via temporary links; binding codes are stored only as hashes; logs record only operation stages and error codes, never binding codes, account identifiers, or RSVP content; write operations use version numbers / transactions and rate limiting.
- **Ready-to-use demo template**: An administrator can click 「导入示例请帖」 (Import Sample Invitation) in one step to get a template with fictional data and five abstract illustrations generated from scratch, for getting familiar with the flow before replacing them with their own data.
- **Reproducible engineering**: No third-party front-end framework and no third-party test dependencies; `node --test` covers the core services and page logic; a generic cloud function packaging script, GitHub Actions CI, and a demo illustration generation script are provided.

## Tech Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Mini Program client | Native WeChat Mini Program (JavaScript + WXML + WXSS) | 5 pages + 1 RSVP component; no third-party UI framework; embedded font subsets |
| Cloud function | Tencent Cloud CloudBase, Node.js 24, `wx-server-sdk@5.0.1-beta.2` | A single `wedding` cloud function routed by `action`; entry point `index.main` |
| Database | CloudBase **PG document database** | Single collection `wedding_records`, storing templates, invitations, photos, RSVPs, binding codes, and rate-limit records by `kind` |
| Storage | CloudBase private cloud storage | Photos are written under the `wedding/` prefix; the cloud function returns temporary access links |
| WeChat API | `wxacode.getUnlimited` | Generates Mini Program codes for binding; the permission is declared in [config.json](cloudfunctions/wedding/config.json) |
| Tests | Node.js built-in `node:test` + `node:assert` | Uses an in-memory database and a mock `wx`; no network access; Node.js 24 |
| Packaging | Windows PowerShell + npm + `tar.exe` | [scripts/package-wedding.ps1](scripts/package-wedding.ps1), installs production dependencies from the lockfile |
| CI | GitHub Actions | [.github/workflows/ci.yml](.github/workflows/ci.yml), runs unit tests on Node 24 |
| Demo illustrations | Python + Pillow (development only) | [scripts/generate-demo-art.py](scripts/generate-demo-art.py) draws from scratch and reads no photos |

## Architecture

```mermaid
flowchart TB
  subgraph MP["WeChat Mini Program miniprogram/"]
    H["home: Home<br/>Sample / My Wedding / Couple Binding"]
    I["invite: Long-form invitation page<br/>+ rsvp-form RSVP component"]
    S["studio: My Wedding / Invitation Studio<br/>Binding applications / Template and invitation lists"]
    E["editor: Template and invitation editor<br/>Banquet details / Text / Photos"]
    M["manage: Invitation management<br/>Open sharing / Binding codes / RSVPs"]
  end

  subgraph CF["CloudBase cloud function wedding (Node.js 24)"]
    IDX["index.js<br/>WEDDING_APPID origin check<br/>Administrator identification / Error normalization"]
    SVC["service.js<br/>Business rules / Permissions / Transactions / Version numbers"]
    IDX --> SVC
  end

  subgraph DATA["Cloud data and resources"]
    DB[("PG document database<br/>wedding_records<br/>template · invite · photo<br/>reply · code · limit")]
    COS[("Private cloud storage<br/>wedding/ photos<br/>temporary URLs only")]
    WX["WeChat Open APIs<br/>wxacode.getUnlimited"]
  end

  U(["Friends and family · with a shared card or link"]) -->|"view / myReply / rsvp / withdraw"| I
  H --> S
  E -->|"seed / photo / edit / save"| IDX
  M -->|"manage / publish / issue / qr / approve / clear / deleteReply"| IDX
  I -->|"wx.cloud.callFunction (action)"| IDX
  S -->|"desk / apply / leave / qr"| IDX
  SVC --> DB
  SVC -->|"uploadFile / getTempFileURL"| COS
  SVC -->|"generate binding Mini Program code"| WX
  ENV["Cloud function environment variables<br/>WEDDING_APPID · WEDDING_ADMINS · CODE_VERSION"] -.-> IDX
```

A typical request:

1. The Mini Program calls `wx.cloud.callFunction({ name: 'wedding', data: { action, ... } })`; [miniprogram/lib/api.js](miniprogram/lib/api.js) uniformly unwraps `{ ok, ... }` or throws an error with a Chinese message.
2. The cloud function entry point verifies the origin AppID (except for `view`), then determines administrator status from `WEDDING_ADMINS` and passes `{ openid, admin }` to [service.js](cloudfunctions/wedding/service.js).
3. The business layer validates fields, permissions, state, versions, and transactions before reading and writing `wedding_records`; photos are separately uploaded to cloud storage and fetched via temporary links; the content returned to a page is already scoped to the caller's identity (a pending couple member sees only the verification code, not the banquet details or the sharing identifier).

### Data Model at a Glance

`wedding_records` is a single collection; documents are distinguished by `kind`, and `_id` values are generated by the server:

| `kind` | `_id` | Purpose |
| --- | --- | --- |
| `template` | random 32-character hexadecimal | Template content `data`, `version`, `updated` |
| `invite` | random 32-character hexadecimal | Invitation content `data`, random `shareId`, `published`, `version`, `source`, `hasReplies`, plus two top-level `bride` / `groom` binding slots (distinct from the `data.bride` name) |
| `photo` | random 32-character hexadecimal | Records the cloud storage `file` and creation time; `data.photos` stores only that ID |
| `reply` | `reply_<sha256(inviteId:user identifier)>` | One per WeChat account per event: `name`, `attending`, `guests`, `invite`, `updated` |
| `code` | `code_<sha256(binding code)>` | Binding code hash, owning invitation and role, expiry time |
| `limit` | `limit_<scope>_<user identifier>` | Call count for a 60-second window (binding applications 6/min, RSVPs 5/min) |

Photos themselves are not stored in the database, only the cloud storage `fileID`; when a photo is viewed, a cloud function exchanges it for a temporary URL.

## Directory Structure

```text
GildedInvite/
├── .env.example                    # Placeholder environment variable notes (never read automatically by code)
├── .github/workflows/ci.yml        # Node 24 unit test CI
├── .gitignore
├── OFL.txt                         # Full text of the SIL OFL 1.1 license for the embedded fonts (keep it, do not delete)
├── README.md                       # Chinese version
├── README.en.md                    # English version (this file)
├── project.config.json             # miniprogramRoot / cloudfunctionRoot / placeholder AppID
├── cloudfunctions/
│   └── wedding/
│       ├── config.json             # Cloud function openapi permission (wxacode.getUnlimited)
│       ├── index.js                # Cloud function entry: origin check, admin identification, error normalization
│       ├── package.json            # wx-server-sdk 5.0.1-beta.2 (Node 24)
│       ├── package-lock.json
│       ├── service.js              # Business rules, permissions, transactions, rate limiting
│       └── seed/
│           ├── data.js             # Fictional demo data (replace it, without fail)
│           └── *.jpg               # Five demo illustrations generated from scratch (redrawable by script)
├── miniprogram/
│   ├── app.js / app.json / app.wxss / sitemap.json
│   ├── assets/                     # Calligraphy, swallow illustration, SVG ornaments and icons, audio
│   │   ├── title.png               # Gold 「喜帖」 (wedding invitation) calligraphy
│   │   ├── swallow.png             # Two swallows and red plum blossoms ornament (no people)
│   │   ├── *.svg                   # Line art: double-happiness characters, fret patterns, ribbons, red thread, icons, and more
│   │   ├── wedding.mp3             # Wedding March theme (about 58.5 seconds)
│   │   └── paper.mp3               # Paper-turn sound effect
│   ├── components/rsvp-form/       # RSVP form component (used for both preview and live)
│   ├── lib/
│   │   ├── api.js                  # Cloud function calls, toasts, confirmations, navigation
│   │   ├── content.js              # Field slots, blank form, public sample, and display calculations
│   │   └── desk.wxss               # Shared styles for admin pages
│   └── pages/
│       ├── home/                   # Home page, sample entry, privacy notice
│       ├── invite/                 # Long-form invitation; score.js message timeline; fonts.wxss font subsets
│       ├── studio/                 # My Wedding / Invitation Studio / binding application
│       ├── editor/                 # Template and invitation editing
│       └── manage/                 # Invitation management, binding codes, RSVPs
├── scripts/
│   ├── generate-demo-art.py        # Generates demo illustrations from scratch with Pillow (development only)
│   └── package-wedding.ps1         # Cloud function deployment zip packaging script
└── tests/
    ├── invite.test.js              # Invitation page, music timeline, sharing and RSVP interactions
    ├── wedding.test.js             # Service layer, permissions, binding, RSVPs, page flows, origin checks
    └── rsvp-fixture.js             # RSVP component test fixture
```

Boilerplate and legacy content removed from the repository: `cloudfunctions/quickstartFunctions`, the old RSVP function `cloudfunctions/submitRsvp`, `pages/index`, `pages/example`, `components/cloudTipModal`, `miniprogram/images` (template screenshots and sample icons), `envList.js`, the unused `assets/g1–g3.jpg` and `p_bride.jpg` / `p_groom.jpg`, and the incomplete `uploadCloudFunction.sh`. `packOptions.ignore` in `project.config.json` is now empty and no longer points to any deleted directory.

> **The old RSVP function is no longer deployed**: The `submitRsvp` cloud function from early environments has been cleanly removed from the repository, and the repository no longer offers a "deprecated compatibility version". If it was ever deployed in your existing environment, delete or disable it in the CloudBase console; all new RSVPs go through `wedding`, and historical RSVPs are not migrated automatically. `quickstartFunctions` does not need to be deployed either.

## Demo Data and Assets

**All names, wedding dates, hotels, addresses, coordinates, copy, and images in this repository are fictional demo content and do not correspond to any real wedding, real person, or real venue.** The demo data exists only so that the project shows the complete experience as soon as it is imported; before real use, **replace all of it** and verify on a real device.

- **Demo data** ([cloudfunctions/wedding/seed/data.js](cloudfunctions/wedding/seed/data.js), written into a template when an administrator uses 「导入示例请帖」 (Import Sample Invitation)):
  - Couple: 林知遥 (Lin Zhiyao) / 沈嘉树 (Shen Jiashu) (fictional); wedding date: 2027-05-20 (the 15th day of the fourth lunar month, a Thursday);
  - Venue: 示例花园宴会厅 (Sample Garden Banquet Hall); address: 示例省示例市示例区示例路 1 号 (No. 1 Sample Road, Sample District, Sample City, Sample Province; a fictional demo address);
  - Coordinates: `30.000000, 120.000000` (GCJ-02 placeholder values, used only for the demo navigation interaction; **not any real banquet venue**);
  - The calligraphy title 「佳期有约」 ("a promised wedding date"), the body text, sign-off, and share text are all generic fictional copy, without any real place names, personal names, or implied real dates.
- **Public sample** (`sample` in [miniprogram/lib/content.js](miniprogram/lib/content.js)): fixed fictional data used by 「欣赏示例请帖」 (View Sample Invitation) on the home page (小满 (Xiaoman) / 知夏 (Zhixia), 2027-05-20, 花园小厅 (Garden Side Hall), 「示例请帖 · 不对应实际宴会」 (Sample invitation · no real banquet)); it neither submits RSVPs nor reads from the cloud; it and `seed` are two separate sets of demo data.
- **Five demo illustrations** (`cloudfunctions/wedding/seed/{cover,glance,together,hands,spring}.jpg`): generated from scratch by [scripts/generate-demo-art.py](scripts/generate-demo-art.py) using only Pillow's geometric drawing, gradients, and noise — **no original photo pixels are read, derived from, or copied**; with a fixed random seed, repeated runs produce the same images. Dimensions follow the original slot ratios: cover `1320×1980`, glance `1320×880`, together `1120×1721`, hands `1120×1680`, spring `1120×1680`, each about 120–250 KB. Each image has 「示例插画 · 非真实照片」 (Sample illustration · not a real photo) printed at the bottom; they depict no people, are not real wedding photos, and are not screenshots of the live app. The images contain no personal metadata such as EXIF, text, or GPS.
- **The `original` demo flag**: The server keeps `original: true` only for an invitation that starts out `true` (the imported sample template, or an invitation generated from that template), and only when `cover` is non-empty and the six fields `bride` / `groom` / `date` / `venue` / `district` / `street` exactly match `seed/data.js`; based on this flag, the page uses the built-in demo cover presentation and dedicated message copy, and shows the notice 「示例模板 · 虚构资料」 (Sample template · fictional data) at the bottom of the cover. Changing any key field or replacing the cover / arched-window / sign-off photo automatically turns it to `false`, the notice disappears, and generic messages and the standard layout are used. It is only a demo flag and plays no part in permission checks.
- **Ornaments (no personal data)**: `title.png` is a gold 「喜帖」 (wedding invitation) calligraphy ornament; `swallow.png` is an illustration of two swallows with red plum blossoms (the old notes record it as generated in-project with imagegen, with no people); `assets/*.svg` are line-art ornaments such as double-happiness characters, fret patterns, ribbons, red thread, and icons. They contain no real people or identity information. Sample avatars and screenshots such as `miniprogram/images/avatar.png` have all been deleted and are not delivered with the repository.
- **Audio metadata**: The two MP3 files in the repository have had their ID3 tags removed (the original tags contained only the track title, composer, and encoder, with no personal names, paths, or device information), and both have been decode-verified in full with ffmpeg. For license notes, see [License and Credits](#license-and-credits).
- **Upload real photos through the editor page**: Do not put real wedding photos into `cloudfunctions/wedding/seed/` or any other directory in the repository — the `seed` directory ships with the cloud function deployment package and is loaded into the cloud function. After launch, an administrator selects photos on the editor page, and the client compresses and uploads them to private cloud storage.

To redraw the demo illustrations (requires Python 3, Pillow, and a Chinese system font): `python scripts/generate-demo-art.py --out cloudfunctions/wedding/seed`. The script writes only these five demo images, and repeated runs produce identical images; do not point it at a real photo directory.

> Verify on a real device: after replacing content, check the couple's names and standing positions, Gregorian / lunar dates, banquet hall, full address, GCJ-02 coordinates, navigation entry, share title, and sign-off item by item before opening sharing. The demo coordinates are placeholders only; using them directly will navigate to the wrong location.

## First-Time Setup

The following steps are for **your own** WeChat Mini Program and CloudBase environment. Console menu names may change between versions; refer to the current interface.

### 0. Prerequisites

- A registered WeChat Mini Program account (with your own **AppID**) and WeChat DevTools;
- An activated Tencent Cloud CloudBase environment with the **PG document database** enabled (the original production environment used this mode; this repository has not been tested on the older, non-PG document database);
- Node.js 24 (with npm), for tests and for packaging the cloud function on Windows;
- Familiarity with [Data Privacy and Launch Compliance](#data-privacy-and-launch-compliance) and [Known Limitations](#known-limitations).

### 1. Import the Project and Replace the AppID and Environment ID

1. Import the repository root with WeChat DevTools. The `appid` in `project.config.json` is `touristappid` (a visitor placeholder under which cloud capabilities are unavailable); replace it with **your own AppID**. This field is not a secret, but committing personal configuration to a public repository is still not recommended.
2. Open [miniprogram/app.js](miniprogram/app.js) and set `globalData.env` to your CloudBase environment ID; if left as `''`, the current Mini Program's default CloudBase environment is used. **Do not write the environment ID into the README or into examples.**
3. Confirm that `miniprogramRoot` in [project.config.json](project.config.json) is `miniprogram/` and `cloudfunctionRoot` is `cloudfunctions/`; this repository has no old pages or images that need to be ignored, and `packOptions.ignore` is empty. If WeChat DevTools generates `project.private.config.json`, it is already ignored by `.gitignore`; do not commit it.

### 2. Create the Database Collection and Private Storage

1. **Database**: In the CloudBase console, enable the PG document database, create the collection `wedding_records` under `pgdoc_data`, and set its permission to **No access (ADMINONLY)**. The Mini Program client does not read or write the database directly; everything goes through the `wedding` cloud function. The PG document database uses collection-level basic permissions and generally does not need JSON security rules. As the data grows, you can add indexes for commonly queried fields (such as `kind`, `shareId`, `bride.user`, `groom.user`, `invite`) as needed; refer to the console for the exact interface.
2. **Storage**: In cloud storage, prepare a private bucket named `wedding` (or a private `wedding/` prefix) and **forbid direct client read/write**. The cloud function uploads photos to `cloudPath: 'wedding/' + <random ID>.<jpg|png>` and then returns temporary links through `getTempFileURL`. Bucket configuration interfaces differ slightly between versions; the key points are: the upload path lands in private storage, clients have no direct read/write permission, and the cloud function can upload and exchange for temporary links normally. Storage must be prepared before importing the sample template or uploading photos; otherwise photo read / upload failures will be reported.

### 3. Deploy the `wedding` Cloud Function and Configure Environment Variables

The cloud function name must be `wedding`, the runtime **Node.js 24**, the entry point **`index.main`**, and the recommended timeout **30 seconds**. Keep the `wxacode.getUnlimited` API permission in [cloudfunctions/wedding/config.json](cloudfunctions/wedding/config.json) (the packaging script includes it automatically).

Choose either of the two deployment methods:

- **Option A (WeChat DevTools)**: right-click the `cloudfunctions/wedding` directory and choose 「上传并部署：云端安装依赖」 (Upload and deploy: install dependencies in the cloud). Good for getting started the first time; the dependency is `wx-server-sdk@5.0.1-beta.2`.
- **Option B (console zip, recommended for reproducibility)**: first generate the zip with the [packaging script](#packaging-the-cloud-function), then upload it in the CloudBase console and choose 「直接部署」 (Direct deploy), with **online dependency installation turned off**. The ZIP root contains `index.js`, `package.json`, `config.json`, and `runtime/` (containing the business code, seed assets, and installed dependencies); the entry point is still `index.main`.

After deployment, set the following under **Cloud Function → wedding → Environment Variables** (do not write real values into repository files):

| Variable | Required? | Default | Notes |
| --- | --- | --- | --- |
| `WEDDING_APPID` | **Required** | None | Your own Mini Program's AppID. Except for public reading via `view`, all operations require the caller's `APPID` to **exactly equal** this value. When it is not configured, only `view` is allowed; other operations are rejected with 「服务尚未完成配置，请联系管理员设置 WEDDING_APPID」 (Service is not fully configured; ask the administrator to set WEDDING_APPID). When it is misconfigured, the message is 「请从本小程序进入」 (Please open from this Mini Program). |
| `WEDDING_ADMINS` | May be left empty at first | Empty | List of administrator account identifiers, separated by English commas or whitespace. Leave it empty first; fill it in after completing [administrator setup](#4-configure-administrators). |
| `CODE_VERSION` | Optional | `release` | The `envVersion` passed when generating a binding Mini Program code: `release` (production), `trial` (trial), `develop` (development). Change it to `trial` when testing Mini Program codes on the trial build. |

Notes:

- **Configure `WEDDING_APPID` before entering the admin area.** Without it, even 「我的婚礼」 (My Wedding) reports a configuration error; public invitations remain readable through `view`, but guest RSVP submission (`myReply` / `rsvp` / `withdraw`) is also a non-`view` operation and only works once the variable is configured.
- Environment variables live only in the CloudBase console. After saving, wait for them to take effect as prompted (restart the function or redeploy if necessary). [.env.example](.env.example) is only a placeholder reference and **is not read automatically by any code**; do not commit real values, API keys, or any secrets.
- If you use Cloud Function V2 and the console requires an API key, keep it in the console only, as required by the current environment; do not write secrets into the Mini Program or the repository.
- `CODE_VERSION` is used only when calling `qr` to generate a binding Mini Program code; if Mini Program codes are unavailable, the text binding code can be copied instead.

### 4. Configure Administrators

The system has **no** "first visitor automatically becomes administrator" entry point and no front-end privilege escalation entry point; administrators are determined only by the cloud function environment variable `WEDDING_ADMINS`. Each administrator corresponds to a 64-character account identifier, computed server-side as `sha256('wedding:' + openid)`; pages never receive the raw OpenID.

1. With `WEDDING_APPID` prepared and `WEDDING_ADMINS` temporarily left empty, open the Mini Program (trial or development build) using **the WeChat account you intend to make administrator**.
2. On the home page, tap 「我的婚礼」 (My Wedding) and confirm to enter the 「我的婚礼」 page; at this point you are not yet an administrator. Scroll to the bottom of the page and tap 「复制我的账号标识」 (Copy my account identifier) to get a 64-character hexadecimal string.
3. Add this identifier to the cloud function environment variable `WEDDING_ADMINS` (separate multiple administrators with English commas), save, and wait for it to take effect.
4. Return to the home page and tap 「我的婚礼」 again. If the configuration is correct, the top of the page should show 「喜帖工作室」 (Invitation Studio) and the tabs 「请帖 / 模板 / 待确认」 (Invitations / Templates / Pending confirmation), indicating that administrator status is active.

Notes:

- Add only account identifiers you have verified yourself; administrator status allows viewing all weddings, editing templates and invitations, approving bindings, and deleting RSVPs.
- Administrators cannot approve their own binding applications; to bind a wedding as a couple member, ask another administrator to approve it (so for production use, configuring at least two trusted administrators is recommended).
- After changing the AppID, migrating environments, or redeploying, recheck whether `WEDDING_APPID`, `WEDDING_ADMINS`, and `CODE_VERSION` are set in the new environment.

### 5. Import the Sample Template and Generate the First Invitation

1. As an administrator, go to 「喜帖工作室 → 模板」 (Invitation Studio → Templates) and tap 「导入示例请帖」 (Import Sample Invitation): the cloud function uploads the five demo illustrations to private storage, creates a private template with fictional data, and opens the editor page. Each import creates a new template.
2. In the editor's 「婚宴」 (Banquet) tab, change the title, the couple's names, left/right positions, date, lunar date, venue, address, coordinates, and the RSVP toggle; in 「文字」 (Text), change the calligraphy title, body text, ending, sign-off, share title, and music toggle; in 「照片」 (Photos), upload group photos for which you have consent (empty slots use decorative images).
3. Tap 「预览」 (Preview) to check the whole invitation; save once you are satisfied. A template may leave some fields empty; choosing 「用此模板生成请帖」 (Generate invitation from this template) asks you to complete the required fields. If the same couple needs two banquets, generate again from the same template; when switching to a different couple, tap 「换一对新人」 (Change couple) first and check the body text and address that remain.
4. A generated invitation is not published by default. Go to the management page, check photos, navigation, text, and the RSVP toggle, then tap 「开放分享」 (Open sharing). After that, send the binding code privately to the bride / groom, or open the invitation and forward it to friends and family via the top-right menu.
5. Before real use, **replace all demo data, demo illustrations, and sample coordinates** with real, verified content; before opening sharing, check the map, calendar, music, and sharing on a real device.

## Packaging the Cloud Function

The repository **does not provide** a prebuilt zip; generate it yourself with the script. Requirements: Windows (PowerShell 5.1 or 7+), Node.js 24 (with npm available), and the system-provided `tar.exe`.

```powershell
# Outputs to artifacts/wedding-cloudfunction.zip by default (artifacts/ is in .gitignore)
./scripts/package-wedding.ps1

# Specify an output directory (created automatically if it does not exist)
./scripts/package-wedding.ps1 -OutputDirectory ../release

# Specify the zip path directly; refuses to overwrite an existing file unless -Force is given
./scripts/package-wedding.ps1 -OutputFile D:/deploy/wedding.zip -Force

# Install dependencies offline when the local npm cache is complete
./scripts/package-wedding.ps1 -Offline
```

What the script does (see [scripts/package-wedding.ps1](scripts/package-wedding.ps1)):

- Creates a build directory in the system temp directory, copies `index.js`, `service.js`, `seed/`, `package.json`, and `package-lock.json` into `runtime/`, and writes a thin entry `index.js` (`exports.main = require('./runtime/index.js').main`), a minimal `package.json`, and `config.json` at the zip root;
- Runs `npm ci --omit=dev --ignore-scripts --no-audit --no-fund` inside `runtime/` to install production dependencies strictly from the lockfile; if any `.node` native modules are found, it aborts and suggests building on Linux;
- Packages `index.js`, `config.json`, `package.json`, and `runtime/` with `tar.exe`, excluding development files such as `.map` and `node_modules/.bin`; cleans up the temporary directory when done;
- Accepts `-NpmRegistry <url>` to switch the npm registry; the default is `https://registry.npmjs.org`.

The generated zip can be uploaded directly to the CloudBase console (choose direct deployment and turn off online dependency installation). The zip contains the five demo illustrations under `seed/` and the business code; it does **not** contain real photos you uploaded to cloud storage, nor any environment variables; after deployment you still need to set `WEDDING_APPID` and the other variables in the console. Check the zip contents yourself before uploading, and do not commit it to the repository.

## Usage Flows and Permission Model

### Administrator View

- **Templates**: create / import a sample / edit / generate invitations. A template may contain only partial data; saving a template does not affect invitations already generated.
- **Invitations**: generating from a template creates an independent snapshot with its own random `shareId`. A newly generated invitation is not published; it can be edited again only after sharing is paused; once there are binding codes, applications, bound identities, or RSVPs have ever been received, the couple's names cannot be changed directly — generate another invitation from the template instead. Changing the couple's names (where allowed) or switching the couple resets `shareId`, and old cards stop working.
- **Open / pause sharing**: once published, anyone with the shared card, link, QR code, or Moments page can view the invitation; after pausing, new requests cannot read it, but screens already opened, screenshots, caches, or unexpired temporary photo links may still exist.
- **Binding codes**: generate / reissue separately for the bride and groom; 16 characters (uppercase letters and digits, with look-alike characters removed), single-use, expiring after 24 hours; reissuing invalidates the old code. The text code or the Mini Program code can be sent privately to the person concerned.
- **Approval**: after seeing an application under 「待确认」 (Pending confirmation), verify the 6-digit verification code with the person through your existing, trusted private chat, then enter the verification code on the management page to approve; you can reject, revoke, or unbind. Approval is double-checked against `ref` (the application reference) and the verification code, to prevent mistakenly approving an old application.
- **RSVPs**: the management page summarizes 「赴宴人数 / 确认份数 / 缺席份数」 (attending guests / confirmed responses / declined responses) and allows deleting entries one by one per event; deletion checks the update time to avoid mistakenly deleting an RSVP that was just modified.

### Couple View

1. The administrator sends one binding code each to the bride and groom. The couple member enters it via 「新人绑定」 (Couple Binding) on the home page, or scans the Mini Program code provided by the administrator to reach the binding page.
2. After submission, the page shows only the 6-digit verification code and the role (bride / groom); wedding details, the sharing entry point, and RSVPs are not yet visible. Send the verification code to the administrator through your existing private chat within 24 hours.
3. After the administrator approves, the couple member can see their own event under 「我的婚礼」 (My Wedding) and view RSVPs for that event (with no delete button); they can withdraw a pending application or unbind. The two weddings of the same couple must be bound and confirmed separately.
4. When a couple member is approved and the invitation is published, they can tap 「查看请帖」 (View invitation) on the management page and forward it to friends and family via the top-right menu; while not approved or while the invitation is not published, they cannot read its content.

### Guest View

- Friends and family **do not need to log in or bind**; tapping a card / Moments post / link forwarded by the couple opens the published invitation. Anyone holding that link can read it, so do not put information in the invitation that you would not want to make public.
- If RSVPs are enabled for the invitation and it is still open, guests can fill in or change their name, attendance intention, and party size on the same page, or withdraw on their own.
- Moments single-page mode (scene `1154`) is read-only and offers no RSVP, calendar, or navigation; open the full Mini Program when you need those features. Samples and editor previews neither read nor submit real RSVPs.

### Cloud Function Actions and Callers

All actions other than `view` require the call to come from the Mini Program specified by `WEDDING_APPID` and to carry an `OPENID`. In the table below, "administrator" and "approved couple member" both refer to identities verified on the server.

| `action` | Caller | Notes |
| --- | --- | --- |
| `view` | Any caller holding a published `shareId` | Returns display data and temporary photo links for the published invitation; excludes internal names, binding information, and RSVPs |
| `desk` | Users who have entered the Mini Program | For administrators, returns all templates / invitations and pending applications; for ordinary users, returns only entries in which they participate with a valid binding |
| `apply` | Users holding a valid binding code | Validates and consumes the binding code; generates a 6-digit verification code; only one role per event; rate-limited to 6 requests/min |
| `rsvp` / `myReply` / `withdraw` | Users holding a published `shareId` | Submit / query / withdraw **their own** RSVP for this event; `rsvp` is rate-limited to 5 requests/min; subject to the RSVP toggle and deadline |
| `manage` | Administrator, or an approved couple member of this event | Administrators see all RSVPs and the `key` used for deletion; approved couple members see only RSVPs for their own event, without `key` |
| `leave` | Users with a valid binding or pending application for this event | Remove their own binding / withdraw their own application |
| `deleteReply` | Administrator | Deletes RSVPs per event, checking `updated` and ownership |
| `photo` | Administrator | Accepts a base64 photo, validates the JPG/PNG magic bytes and `< 900 KB`, then writes it to private storage |
| `seed` | Administrator | Imports the demo template (five demo illustrations + fictional data) |
| `edit` | Administrator | Reads template or invitation content and current temporary photo links |
| `save` | Administrator | Creates / saves a template or invitation; optimistic locking via version number; an invitation needs sharing paused first; couple-change restrictions and `shareId` reset |
| `publish` | Administrator | Opens / pauses invitation sharing; with version number check |
| `issue` / `qr` | Administrator | Generates / reissues binding codes; generates a Mini Program code for a code that is currently issued |
| `approve` / `clear` | Administrator | Approves (verification code + no self-approval) / rejects, revokes, unbinds |

## Tests and On-Device Checks

In the repository root, with **Node.js 24**, run:

```bash
node --test tests/*.test.js
```

There are currently 22 test cases, all using Node's built-in test runner; no `npm install` is needed, and no network or cloud environment is accessed. Tests cover:

- `tests/wedding.test.js`: in-memory data fixtures and mock `wx` / `Page` for the service layer. Covers first-time binding and wrong codes, request rate limiting under concurrency, template and invitation snapshots, `shareId` and pausing sharing, independent application / verification / approval / withdrawal / unbinding / expiry for the two couple members, cross-event isolation, administrator self-approval and unauthorized access, a guest forging administrator identity, photo upload validation, RSVP uniqueness and the deadline (Beijing time), administrator deletion of RSVPs, origin AppID checks (`WEDDING_APPID` unset / mismatched / matching), and the chained flows across the home page, studio, editor, management page, and RSVP component;
- `tests/invite.test.js`: invitation page date and couple figure positions, map and all-day calendar, countdown across day boundaries, music and message timeline, muting and restoring after returning from the background, retrying when bundled audio fails to load, scroll scenes and navigation bar color, photo preview and fade-in, RSVP preview / close / read-only single-page mode, share path and title, as well as message-timestamp completeness (including audio file existence checks) and the demo template's cover notice.

**Unit tests are not on-device acceptance.** Tests replace the WeChat runtime, CloudBase PG, cloud storage, and open APIs with mocks; the following items must be tested in your own environment:

- [ ] After deployment, first confirm `WEDDING_APPID` is correct: non-`view` operations work; when it is temporarily cleared, they should be rejected; a wrong AppID should produce 「请从本小程序进入」 (Please open from this Mini Program).
- [ ] Using the trial build, walk through the full flow as each of the four identities — administrator, bride, groom, and ordinary guest; check wrong codes, expired codes, reissued codes, rejection / withdrawal / unbinding, RSVP isolation between two events, and pausing / resuming sharing.
- [ ] In the database and storage consoles, confirm that clients cannot read beyond their permissions; confirm that the environment ID in the Mini Program's `app.js` and the cloud function deployment are in the **same environment**; confirm that cloud function logs contain no binding codes, account identifiers, RSVP content, or photo links.
- [ ] On real devices, check album image selection and compression (photos >900 KB can be compressed under the limit or produce a clear message), temporary photo links, generated Mini Program codes, map navigation / copy address, all-day calendar, music and mute, and the paper-turn sound effect; test at least one Android and one iOS device.
- [ ] Open from a friend card, Moments, and a chat link separately; check that Moments single-page mode (scene `1154`) is read-only with no RSVP / navigation; check that old links stop working after pausing sharing and work again after resuming.
- [ ] Import the sample invitation and generate a sample invitation; confirm that the page, music, countdown, demo illustrations, and the 「示例插画 · 非真实照片」 (Sample illustration · not a real photo) label display correctly; then delete / replace them with real content.
- [ ] Before submitting for review, check on real devices the privacy protection guideline pop-up, user authorization, and the fallback messages after denial; prepare a test invitation for review with fictional data, binding instructions, and notes for administrator cooperation.

For CI, see [.github/workflows/ci.yml](.github/workflows/ci.yml); it runs only the Node 24 unit tests above and does not deploy cloud functions or access CloudBase.

## Data Privacy and Launch Compliance

> The following describes the engineering implementation and suggestions and **does not constitute legal advice**. Before launch, assess each item against your own entity, actual purposes, and applicable laws (such as the Personal Information Protection Law and the Data Security Law, as well as WeChat platform rules), and consult a professional if necessary.

### What Data Is Processed

| Data | Location | Purpose and access boundaries |
| --- | --- | --- |
| WeChat OpenID | Obtained only at cloud function runtime from `cloud.getWXContext()` | Not returned directly to the front end; used to identify callers and derive rate-limit keys and account identifiers. The administrator list stores 64-character identifiers computed as `sha256('wedding:' + openid)` |
| Invitation content | `wedding_records` (`template` / `invite`) | Couple's names, wedding date, lunar date, banquet venue, address, coordinates, calligraphy title, body text, sign-off, share title, theme, RSVP toggle, etc.; entered by administrators |
| RSVP | `wedding_records` (`reply`) | Name (≤16 characters), whether attending, party size (1–8, including the guest), update time; provided voluntarily; visible to administrators and approved couple members |
| Photos | Private cloud storage `wedding/` + `photo` records | Group photos uploaded by administrators; temporary URLs returned through cloud functions; obtain consent from the people in the photos first |
| Binding codes, verification codes | `code` (hash only) + the binding slots of `invite` | Binding codes are stored only as `sha256` keys; the 6-digit verification code is stored in the invitation document and returned only to the pending applicant and administrators; cleared or invalidated after approval / rejection / revocation |
| Rate-limit records | `wedding_records` (`limit`) | 60-second window counts, used for anti-abuse; not used for profiling |
| Local preferences | WeChat local storage `wedding_sound` | Stores only a boolean for whether audio is muted; never uploaded |
| Runtime logs | Cloud function logs | Record only stage names and controlled error codes (such as `record.get`, `unknown`); never binding codes, account identifiers, RSVP content, or photo URLs |

### Permissions and Visibility

- **Public scope**: `view` on a published invitation requires no binding; **anyone with the shared card / link / QR code can read it** (including the couple's names, date, hotel address, and photos). Pausing sharing only blocks subsequent reads; it cannot recall screenshots already taken, content already cached, or temporary photo links that have not yet expired. Share only with people you are willing to make it public to, and do not put information in the invitation that you do not want passed on.
- **Admin boundary**: Clients have no direct access to the database or cloud storage; administrators are specified by `WEDDING_ADMINS` and can view all weddings; approved couple members can see only the event they are bound to; pending applications return only the verification code and do not leak banquet details or RSVPs; administrators cannot approve their own applications; each event is authorized independently.
- **Family / multiple administrators**: Administrators can see everyone's RSVPs and all invitations, so add only trusted accounts to `WEDDING_ADMINS`; approving an administrator's own binding application must be done by another administrator.
- **RSVP boundaries**: Names and party sizes are entered by guests themselves, with no real-name verification, and rate limiting cannot prove a guest's identity; RSVP content is shown to the couple members of that event and to administrators, and administrators can delete inaccurate RSVPs.
- **Photos**: The client compresses photos before upload; the server only checks the file header and size (< 900 KB) and **does not perform server-side re-encoding, EXIF stripping, or content moderation**. If photos contain GPS or device information, handle it yourself before uploading; upload only photos for which you have consent. Removing a photo only removes the current reference; the template or other invitations may still reference the same cloud file; photos that were uploaded but not saved to a draft may also remain in storage and need periodic checking and cleanup.
- **Account identifiers**: `sha256('wedding:' + openid)` is an unsalted pseudonymous identifier; it is not public information, but it is not equivalent to anonymization either. Do not publish the value of `WEDDING_ADMINS` through public channels.

### Retention, Deletion, and User Rights

The code has **no** automatic expiry cleanup job. Write "when to delete, and what to delete" into your privacy notice and actually carry it out:

- RSVPs: RSVPs stop being accepted at 00:00 Beijing time on the day after the wedding; we recommend that, within the period you have told guests about, an administrator delete them on the management page after the banquet, or delete the corresponding `reply` records directly; guests can edit / withdraw their own RSVPs. Unbinding or deleting an RSVP does not automatically delete `limit` records.
- Photos and invitations: Pausing sharing immediately prevents new reads; after the event, delete invitations, templates, and cloud storage files that are no longer needed, within the period you have communicated. Deleting a template / invitation does not automatically delete `photo` records or storage files; **before deleting cloud files, confirm that no other template / invitation references the same photo**, then clean up the records and files.
- Binding codes / applications: Binding codes expire after 24 hours, and pending applications expire after 24 hours; expired or unneeded `code` records, photos uploaded in unsaved drafts, and old `limit` records currently need manual cleanup by an administrator or operator, or you can implement a scheduled cloud function to handle them.
- Deletion requests: Provide a working contact channel in your privacy notice, verify identity, and have an administrator handle the request; do not keep data beyond the period you communicated on the grounds that "sharing has been opened" or "a binding exists".
- Also be aware during changes / pauses: backups, cloud provider logs, and cards already forwarded may retain copies; keep these consistent with your cloud service and WeChat platform configurations.

### Review Submission and Compliance Checklist (Recommended)

- **WeChat privacy protection guidelines**: Declare truthfully and configure purposes according to the capabilities actually enabled — for example, album selection and image preview (selecting / viewing uploaded group photos), calendar (add to calendar), clipboard (copy address / binding code / account identifier), map (open the banquet venue), and so on; refer to the latest WeChat Official Accounts Platform's User Privacy Protection Guidelines and API requirements. Do not declare APIs you do not use; update the declaration when adding features.
- **Service category**: Choose a service category according to your actual business and entity qualifications (requirements differ for wedding invitations / tools / lifestyle services, etc.), subject to WeChat Official Accounts Platform category rules and review feedback; do not provide production administrator identity in review materials, and do not add review-bypass logic to the front end.
- **Review test data**: Prepare a working test invitation path, binding instructions, and admin notes with fictional data, and arrange for an administrator to cooperate in verifying test applications; dispose of the test data within the period you communicated after the review.
- **Content and assets**: Ensure that the calligraphy titles, copy, photos, music, and fonts all have lawful sources or authorization; the repository's demo illustrations and fictional data can be used directly to try the features, but for production launch, replace the demo data and sample coordinates and comply with the respective licenses for fonts (OFL), music, and sound effects (see the next section).
- **Data security**: Safeguard the administrator WeChat accounts and cloud environment accounts; do not commit `WEDDING_ADMINS`, environment IDs, real AppIDs, API keys, secrets, or real user data to the repository; if leakage is suspected, immediately change the administrator configuration and clean up the affected data.
- **Minors / sensitive information**: Invitations and RSVPs are aimed at friends and family; do not collect unnecessary sensitive personal information such as ID numbers, bank cards, or health information; if your use goes beyond the purposes of this repository, re-evaluate.

## Known Limitations

- WeChat Mini Program only; the admin console is also a Mini Program page, with no standalone web backend. Deployment relies on the CloudBase PG document database (not verified on the older, non-PG document database), and the cloud function runtime is written for Node.js 24.
- Published access is **readable by anyone holding the link**; no per-guest invitation link or identity verification is generated, and screenshots, forwarding, and caching cannot be prevented. `shareId` is a random 32-character hexadecimal string and hard to enumerate, but once forwarded it should be treated as public.
- Administrators can only be configured through environment variables; there is no administrator management interface, operation audit page, or secondary-approver role — all administrators have identical permissions. Changes to `WEDDING_ADMINS` must be made in the console and take effect after a wait.
- There is no automatic data retention / expiry cleanup job; `reply`, `photo`, `limit`, expired `code`, and orphan files (photos uploaded in unsaved drafts, photos whose references have been removed) may continue to occupy storage; see "Retention, Deletion, and User Rights" above for details.
- On the server, photos are checked only for magic bytes and size; there is no re-encoding, no EXIF removal, no content moderation, and no virus scanning; client-compressed photos may still retain original metadata.
- There is no RSVP export, bulk import, message notifications, waitlist / seating arrangement, message wall, multi-language support, payment, or statistical reporting; the admin page's RSVP and directory queries read the whole collection and then sort it, so very large data volumes may require pagination, indexes, or redesign.
- There is no automated backup / restore, data migration tooling, or staged rollout; CloudBase handles database and cloud function operations, so confirm backups and monitoring in the console yourself.
- `wedding.mp3` is tied to the message timeline (about 58.5 seconds); replacing the music requires updating the timestamps in [miniprogram/pages/invite/score.js](miniprogram/pages/invite/score.js) accordingly. Fonts are embedded as subsets; new characters may fall back to system fonts.
- All tests are Node unit / simulation tests; there are no real cloud environment integration tests, end-to-end tests, performance stress tests, or on-device automation. CloudBase PG behavior, storage permissions, WeChat Open APIs, audio decoding, maps, calendar, album compression, and single-page mode must all be verified item by item against the [on-device checklist](#tests-and-on-device-checks).
- This project is designed for small-scale wedding invitations (tens to hundreds of guests, a small number of events); high concurrency, large-scale multi-tenancy, and commercial SaaS scenarios require additional architecture and compliance work.
- This repository does not include an overall project LICENSE; the licensing situations for third-party fonts, music, sound effects, and illustrations are not all the same. See the next section.

## License and Credits

### Project as a Whole

This repository **does not include a `LICENSE` file and does not declare any open-source license**; copyright in the code and original documentation belongs to the original author, and except as required by applicable law or third-party licenses, no permission to copy, modify, redistribute, or use commercially is granted automatically. If you wish to release it under an open-source license, first confirm the licenses for the fonts, music, sound effects, illustrations, and third-party dependencies, then add a LICENSE yourself and keep the source notes in this section. Please also do not describe this project as having been open-sourced with authorization.

### Fonts (SIL Open Font License 1.1)

[OFL.txt](OFL.txt) contains the full text and copyright notices of the **SIL Open Font License 1.1** used by the fonts embedded in the project, covering:

- **Noto Serif SC** (Google Inc.) — for Song-style body text;
- **Ma Shan Zheng (马善政楷书)** — for calligraphy titles / handwritten-style headings;
- **Pinyon Script** — for English handwritten script;
- **Cormorant Garamond** — for numerals and English serif text.

The pages embed the needed WOFF2 glyph subsets via [miniprogram/pages/invite/fonts.wxss](miniprogram/pages/invite/fonts.wxss); new characters fall back to system fonts. Keep `OFL.txt` as is and comply with the OFL terms (including the prohibition on selling the fonts by themselves and the reserved-font-name restrictions on modified versions); if you replace or extend the fonts, supply the corresponding licenses yourself.

### Music and Sound Effects

- **`miniprogram/assets/wedding.mp3`**: an approximately 58.5-second piano and cello arrangement that excerpts and performs the Wedding March theme from Mendelssohn's *A Midsummer Night's Dream*, Op. 61, No. 9. The source and license notes follow the original project README: the source score is the [public-domain score in the University of Rochester's Sibley Music Library collection](https://urresearch.rochester.edu/institutionalPublicationPublicView.action?institutionalItemVersionId=23098), arranged by C. E. Willing and published by Novello in London in 1900; the piano is synthesized locally, and the cello uses CC0 instrument samples from [Versilian Studios VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/). **This project does not include a separate license file for this recording / arrangement**; if you redistribute it, play it publicly, or use it commercially, verify the licenses applicable to the score, the arrangement, and the samples yourself, or replace it with your own / licensed audio.
- **`miniprogram/assets/paper.mp3`**: a short paper-turn sound effect (about 1.24 seconds) played when the cover is tapped. The original project README did not record its source or license, and this repository cannot verify it further; confirm it yourself before redistribution, or replace it with a self-made / licensed sound effect.
- File-level ID3 tags have been removed from both MP3 files; attribution for the track title, composer, and samples is retained in this document and in this paragraph's notes.

### Illustrations and Decorations

- **`miniprogram/assets/swallow.png` (two swallows and red plum blossoms)**: according to the original project notes, it was generated in-project with imagegen, with no people and no text. The generation prompt is retained below (for provenance only; it does not waive the terms of the generation service):

  <details>
  <summary>Original generation prompt</summary>

  A single premium Chinese wedding stationery illustration asset on FULLY TRANSPARENT background. Very wide horizontal panorama 3:1 aspect if possible. Elegantly sparse, refined, classical Chinese gongbi watercolor and gilded ink, museum-quality Chinese brushwork, deluxe contemporary Chinese wedding invitation quality. Composition: one very beautiful slender plum blossom branch comes in from the very LEFT edge halfway down, flowing almost horizontally from left to right in a graceful S curve ending around 58% of the width. It carries small clusters of very finely detailed deep carmine, vermilion, ruby red and pale blush winter plum blossoms, golden stamens, dark umber fine twigs with delicate metallic-gold filigree highlights, a few tiny golden buds and a few stray windblown red petals. On the RIGHT half, exactly TWO graceful small Chinese barn swallows flying toward each other at differing heights, airy negative space around them, with elegant forked tails and wings extended at different angles. Ink wash charcoal feathers with ivory belly, subtle gold fine line detailing and little crimson throats. The birds are clearly separate from each other and the branch; both birds fully visible without touching the edges. Beautiful harmony of a very few elements. Sophisticated artisan illustration, not cartoonish, not vector. NO written characters or letters, no seals, no calligraphy, no logos, no shadows, NO background, no paper or background tint, no clouds, no frame, no mountains or landscape. The isolated fine art ink motifs only on transparent background.

  </details>

- **`miniprogram/assets/title.png` (gold 「喜帖」 calligraphy)**: a calligraphy ornament bitmap supplied with the project. The original notes do not record its specific generation method or license, and this repository cannot verify it further; confirm it yourself before redistribution, or recreate it with OFL fonts.
- **`miniprogram/assets/*.svg`**: project line-art ornaments such as double-happiness characters, fret patterns, ribbons, red thread, bamboo branches, and toolbar icons, provided with the project, without a separate license attached.
- **`cloudfunctions/wedding/seed/*.jpg` (five demo illustrations)**: drawn from scratch by [scripts/generate-demo-art.py](scripts/generate-demo-art.py) (Pillow geometric, gradient, and noise synthesis), reading or deriving from no real photos and containing no real people; each image is printed with 「示例插画 · 非真实照片」 (Sample illustration · not a real photo). They can be regenerated or replaced as needed. Generation renders the label text using a system-provided Chinese font; the repository does not distribute that font file.

### Third-Party Dependencies

The cloud function depends on `wx-server-sdk@5.0.1-beta.2` and its transitive dependencies, under the licenses of their respective npm packages; versions, integrity checks, and the dependency tree are in [cloudfunctions/wedding/package-lock.json](cloudfunctions/wedding/package-lock.json). The repository does not include `node_modules`. The demo illustration generation script uses Pillow (development only; install it yourself); tests use only Node.js built-in modules.

### Acknowledgements

- Mendelssohn's Wedding March and C. E. Willing's historical arrangement; the public-domain score from the University of Rochester's Sibley Music Library; Versilian Studios' VSCO 2 Community Edition;
- Google Fonts and the authors and maintainers of Noto Serif SC, Ma Shan Zheng, Pinyon Script, and Cormorant Garamond;
- Tencent Cloud CloudBase and the WeChat Mini Program platform;
- All the friends who helped test, forward, and give feedback at the wedding, and the couples who were willing to share this small token of care.

---

If this project is helpful to you, you are welcome to Star it, open an Issue, or borrow the implementation ideas to build your own invitation and assets; **before forwarding or launching, please reconfirm all privacy and asset-licensing matters**.
