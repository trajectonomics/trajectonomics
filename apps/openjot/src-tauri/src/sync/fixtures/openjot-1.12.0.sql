-- Frozen fixture: OpenJot 1.12.0 database, written at commit e157ff478. Never overwritten; a later schema gets a new file.
BEGIN TRANSACTION;
CREATE TABLE accounts (
            id TEXT PRIMARY KEY,
            name_en TEXT NOT NULL,
            name_th TEXT NOT NULL,
            kind TEXT NOT NULL,
            bank_code TEXT,
            color TEXT NOT NULL,
            uses_shared_album INTEGER NOT NULL DEFAULT 0,
            enabled INTEGER NOT NULL DEFAULT 1
        );
INSERT INTO "accounts" VALUES('kbank','K PLUS','ธนาคารกสิกรไทย','bank','004','#138F2D',0,1);
INSERT INTO "accounts" VALUES('scb','SCB','ธนาคารไทยพาณิชย์','bank','014','#4E2A84',0,1);
INSERT INTO "accounts" VALUES('ktb','Krungthai NEXT','ธนาคารกรุงไทย','bank','006','#1BA5E0',1,1);
INSERT INTO "accounts" VALUES('bbl','Bualuang mBanking','ธนาคารกรุงเทพ','bank','002','#1E4598',0,1);
INSERT INTO "accounts" VALUES('ttb','ttb touch','ทหารไทยธนชาต','bank','011','#F26B21',0,1);
INSERT INTO "accounts" VALUES('gsb','MyMo','ธนาคารออมสิน','bank','030','#EB198D',1,1);
INSERT INTO "accounts" VALUES('bay','Krungsri','ธนาคารกรุงศรีอยุธยา','bank','025','#FEC43B',0,1);
INSERT INTO "accounts" VALUES('truemoney','TrueMoney Wallet','ทรูมันนี่','wallet',NULL,'#F36F21',0,1);
INSERT INTO "accounts" VALUES('make','MAKE by KBank','เมค','wallet','004','#00C389',0,1);
INSERT INTO "accounts" VALUES('paotang','Paotang','เป๋าตัง','wallet','006','#1B65B5',0,1);
INSERT INTO "accounts" VALUES('cimb','CIMB Thai','ซีไอเอ็มบี ไทย','bank','022','#C8102E',0,1);
INSERT INTO "accounts" VALUES('uob','UOB','ธนาคารยูโอบี','bank','024','#0C2074',0,1);
INSERT INTO "accounts" VALUES('clicx','CLICX','คลิกซ์','bank','088','#FF5A1F',0,1);
INSERT INTO "accounts" VALUES('kept','Kept','คีพ','bank','025','#F7B500',0,1);
INSERT INTO "accounts" VALUES('dime','DIME','ไดม์','bank','069','#F04E98',0,1);
INSERT INTO "accounts" VALUES('dimeinvest','DIME Invest','ไดม์ อินเวสต์','invest',NULL,'#F04E98',0,0);
INSERT INTO "accounts" VALUES('kkp','KKP','เกียรตินาคินภัทร','bank','069','#592C88',0,1);
INSERT INTO "accounts" VALUES('ghb','GHB ALL','ธนาคารอาคารสงเคราะห์','bank','033','#E97826',0,1);
INSERT INTO "accounts" VALUES('baac','BAAC','ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร','bank','034','#2E7D32',0,1);
INSERT INTO "accounts" VALUES('tisco','TISCO','ทิสโก้','bank','067','#0A3D74',0,1);
INSERT INTO "accounts" VALUES('lhb','LH Bank','ธนาคารแลนด์ แอนด์ เฮ้าส์','bank','073','#00A651',0,1);
INSERT INTO "accounts" VALUES('cash','Cash','เงินสด','cash',NULL,'#10b981',0,1);
INSERT INTO "accounts" VALUES('bitkub','Bitkub','บิทคับ','invest',NULL,'#0CCC6C',0,0);
INSERT INTO "accounts" VALUES('innovestx','InnovestX','อินโนเวสท์เอกซ์','invest',NULL,'#542484',0,0);
INSERT INTO "accounts" VALUES('binanceth','Binance TH','บินแนนซ์ ทีเอช','invest',NULL,'#E4B40C',0,0);
INSERT INTO "accounts" VALUES('webullth','Webull TH','เว็บบูล ประเทศไทย','invest',NULL,'#0C3CFC',0,0);
INSERT INTO "accounts" VALUES('finnomena','Finnomena','ฟินโนมีนา','invest',NULL,'#E4FC3C',0,0);
INSERT INTO "accounts" VALUES('kmyfunds','K-My Funds','เค-มาย ฟันด์','invest',NULL,'#245454',0,0);
INSERT INTO "accounts" VALUES('hshgoldnow','Gold Now (HSH)','ฮั่วเซ่งเฮง โกลด์ นาว','invest',NULL,'#243C54',0,0);
INSERT INTO "accounts" VALUES('liberator','Liberator','ลิเบอเรเตอร์','invest',NULL,'#0C24E4',0,0);
INSERT INTO "accounts" VALUES('orbix','Orbix','ออร์บิกซ์','invest',NULL,'#0C3C24',0,0);
INSERT INTO "accounts" VALUES('bitazza','Bitazza','บิทาซซ่า','invest',NULL,'#0CFC84',0,0);
INSERT INTO "accounts" VALUES('coinsth','Coins TH','คอยน์ส','invest',NULL,'#246CCC',0,0);
INSERT INTO "accounts" VALUES('kucointh','KuCoin TH','คูคอยน์ ประเทศไทย','invest',NULL,'#0CB484',0,0);
INSERT INTO "accounts" VALUES('zcomex','Z.com EX','ซีดอทคอม อีเอ็กซ์','invest',NULL,'#CC2424',0,0);
INSERT INTO "accounts" VALUES('kubwallet','KUB Wallet','คับ วอลเล็ต','invest',NULL,'#0CB454',0,0);
INSERT INTO "accounts" VALUES('pi','Pi Financial','พาย ไฟแนนเชียล','invest',NULL,'#24CC9C',0,0);
INSERT INTO "accounts" VALUES('finansiahero','Finansia HERO','ไฟแนนเซีย ฮีโร่','invest',NULL,'#3C3C6C',0,0);
INSERT INTO "accounts" VALUES('streaming','Streaming','สตรีมมิ่ง เซ็ทเทรด','invest',NULL,'#0C3CFC',0,0);
INSERT INTO "accounts" VALUES('kstradeplus','KS Trade Plus','เคเอส เทรด พลัส','invest',NULL,'#243C3C',0,0);
INSERT INTO "accounts" VALUES('ksone','KS One','เคเอส วัน','invest',NULL,'#245454',0,0);
INSERT INTO "accounts" VALUES('kcybertrade','K-Cyber Trade','เค ไซเบอร์ เทรด','invest',NULL,'#54CC9C',0,0);
INSERT INTO "accounts" VALUES('yuantanavi','Yuanta Navi','หยวนต้า นาวี','invest',NULL,'#0C549C',0,0);
INSERT INTO "accounts" VALUES('yuantaglobal','Yuanta Global Plus','หยวนต้า โกลบอล พลัส','invest',NULL,'#0C549C',0,0);
INSERT INTO "accounts" VALUES('wealthconnex','Wealth Connex','เวลธ์ คอนเน็กซ์','invest',NULL,'#0C2454',0,0);
INSERT INTO "accounts" VALUES('krungsristockexpert','Krungsri Stock Expert','กรุงศรี สต็อก เอ็กซ์เพิร์ท','invest',NULL,'#FCCC0C',0,0);
INSERT INTO "accounts" VALUES('krungsrifund','iFund Krungsri','ไอฟันด์ กรุงศรี','invest',NULL,'#CCB46C',0,0);
INSERT INTO "accounts" VALUES('maybankinvest','Maybank Invest','เมย์แบงก์ อินเวสต์','invest',NULL,'#CCCC6C',0,0);
INSERT INTO "accounts" VALUES('poemsth','POEMS','โพเอมส์ ประเทศไทย','invest',NULL,'#0C243C',0,0);
INSERT INTO "accounts" VALUES('kgipowertrade','KGI Power Trade','เคจีไอ พาวเวอร์เทรด','invest',NULL,'#0C246C',0,0);
INSERT INTO "accounts" VALUES('kgiwealth','KGI Wealth','เคจีไอ เวลธ์','invest',NULL,'#0C0C54',0,0);
INSERT INTO "accounts" VALUES('aspsmart','ASP Smart','เอเอสพี สมาร์ท','invest',NULL,'#0C0C54',0,0);
INSERT INTO "accounts" VALUES('cgsith','CGSI','ซีจีเอสไอ ประเทศไทย','invest',NULL,'#E40C24',0,0);
INSERT INTO "accounts" VALUES('wealthme','WealthMe','เวลธ์มี','invest',NULL,'#0C9CE4',0,0);
INSERT INTO "accounts" VALUES('thinkplus','Think+','ธนชาต ธิงค์พลัส','invest',NULL,'#0C3C6C',0,0);
INSERT INTO "accounts" VALUES('wealthmagik','WealthMagik','เวลธ์มาจิก','invest',NULL,'#3CB4E4',0,0);
INSERT INTO "accounts" VALUES('ibkr','IBKR Mobile','ไอบีเคอาร์','invest',NULL,'#E40C24',0,0);
INSERT INTO "accounts" VALUES('ibkrglobaltrader','IBKR GlobalTrader','ไอบีเคอาร์ โกลบอลเทรดเดอร์','invest',NULL,'#E40C24',0,0);
INSERT INTO "accounts" VALUES('jittawealth','Jitta Wealth','จิตตะ เวลธ์','invest',NULL,'#0CCCB4',0,0);
INSERT INTO "accounts" VALUES('scbamfundclick','SCBAM Fund Click','เอสซีบีเอเอ็ม ฟันด์คลิก','invest',NULL,'#542484',0,0);
INSERT INTO "accounts" VALUES('krungsrifunds','Krungsri @ccess','แอคเซส โมบายล์ กรุงศรี','invest',NULL,'#FCCC0C',0,0);
INSERT INTO "accounts" VALUES('bblam','BBLAM','บัวหลวง ฟันด์','invest',NULL,'#243C84',0,0);
INSERT INTO "accounts" VALUES('bffundtrading','BF Fund Trading','บีเอฟ ฟันด์ เทรดดิ้ง','invest',NULL,'#0C24B4',0,0);
INSERT INTO "accounts" VALUES('principalth','Principal TH','พรินซิเพิล ไทย','invest',NULL,'#0C9CE4',0,0);
INSERT INTO "accounts" VALUES('uobam','UOBAM Invest','ยูโอบี แอสเสท','invest',NULL,'#243C84',0,0);
INSERT INTO "accounts" VALUES('tiscofunds','TISCO My Funds','ทิสโก้ มาย ฟันด์','invest',NULL,'#246CB4',0,0);
INSERT INTO "accounts" VALUES('mfcwealth','MFC Wealth','เอ็มเอฟซี เวลธ์','invest',NULL,'#CC0C0C',0,0);
INSERT INTO "accounts" VALUES('ktamfunds','KTAM Smart Trade','กรุงไทย สมาร์ท เทรด','invest',NULL,'#0CB4E4',0,0);
INSERT INTO "accounts" VALUES('eastspring','Eastspring M Choice','อีสท์สปริง เอ็ม ชอยส์','invest',NULL,'#E42424',0,0);
INSERT INTO "accounts" VALUES('oneam','ONEAM','วันแอสเสท','invest',NULL,'#3C546C',0,0);
INSERT INTO "accounts" VALUES('lhfund','LHFund Online','แอลเอชฟันด์ ออนไลน์','invest',NULL,'#0C9C9C',0,0);
INSERT INTO "accounts" VALUES('orbixinvest','Orbix Invest','ออร์บิกซ์ อินเวสต์','invest',NULL,'#E4546C',0,0);
INSERT INTO "accounts" VALUES('mtsgold','MTS Gold','ออมทอง x แม่ทองสุก','invest',NULL,'#FC0C3C',0,0);
INSERT INTO "accounts" VALUES('mtsgoldx','MTSGoldX','เอ็มทีเอส โกลด์เอ็กซ์','invest',NULL,'#0C2454',0,0);
INSERT INTO "accounts" VALUES('ausiris','Ausiris','ออสิริส','invest',NULL,'#0C2454',0,0);
INSERT INTO "accounts" VALUES('allgold','ALLGOLD','ออลโกลด์ ออโรร่า','invest',NULL,'#FC9C0C',0,0);
INSERT INTO "accounts" VALUES('ylg','YLG Gold','วายแอลจี','invest',NULL,'#CCB46C',0,0);
INSERT INTO "accounts" VALUES('gold2go','GOLD2go','โกลด์ทูโก อินเตอร์โกลด์','invest',NULL,'#0C9CE4',0,0);
INSERT INTO "accounts" VALUES('goldinvest','GCAP Gold Invest','โกลด์ อินเวสต์ จีแคป','invest',NULL,'#0C2454',0,0);
INSERT INTO "accounts" VALUES('thongtae','Thongtae','ทองแท้ ไชน์นิ่งโกลด์','invest',NULL,'#540C24',0,0);
INSERT INTO "accounts" VALUES('card_kbank','KBank credit card','บัตรเครดิตกสิกรไทย','card',NULL,'#138F2D',0,0);
INSERT INTO "accounts" VALUES('card_scb','CardX (SCB)','บัตรเครดิตคาร์ดเอ็กซ์','card',NULL,'#4E2A84',0,0);
INSERT INTO "accounts" VALUES('card_ktc','KTC','เคทีซี','card',NULL,'#0B4F9C',0,0);
INSERT INTO "accounts" VALUES('card_krungsri','Krungsri credit card','บัตรเครดิตกรุงศรี','card',NULL,'#FEC43B',0,0);
INSERT INTO "accounts" VALUES('card_bbl','Bangkok Bank credit card','บัตรเครดิตกรุงเทพ','card',NULL,'#1E4598',0,0);
INSERT INTO "accounts" VALUES('card_ttb','ttb credit card','บัตรเครดิตทีทีบี','card',NULL,'#F26B21',0,0);
INSERT INTO "accounts" VALUES('card_uob','UOB credit card','บัตรเครดิตยูโอบี','card',NULL,'#0A2A6B',0,0);
INSERT INTO "accounts" VALUES('card_aeon','AEON','อิออน','card',NULL,'#E60012',0,1);
CREATE TABLE activity_log (
            local_date TEXT PRIMARY KEY,
            slips_synced INTEGER NOT NULL DEFAULT 0,
            records_categorized INTEGER NOT NULL DEFAULT 0
        );
INSERT INTO "activity_log" VALUES('2026-11-03',2,1);
CREATE TABLE app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
INSERT INTO "app_settings" VALUES('cards_migrated','1');
INSERT INTO "app_settings" VALUES('language','th');
INSERT INTO "app_settings" VALUES('ocr_api_key','synthetic-test-key');
CREATE TABLE balance_anchors (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            pocket_id TEXT,
            balance_satang INTEGER NOT NULL,
            local_date TEXT NOT NULL,
            set_at TEXT NOT NULL
        , kept INTEGER NOT NULL DEFAULT 0);
INSERT INTO "balance_anchors" VALUES('anchor_1','baac',NULL,12345600,'2026-10-31','2026-10-31T16:30:00Z',0);
INSERT INTO "balance_anchors" VALUES('anchor_kept','bay',NULL,500000,'2026-11-01','2026-11-01T03:00:00Z',1);
CREATE TABLE budgets (
            id TEXT PRIMARY KEY,
            scope_type TEXT NOT NULL,
            scope_id TEXT,
            period_type TEXT NOT NULL DEFAULT 'monthly',
            limit_satang INTEGER NOT NULL,
            alert_threshold_pct INTEGER NOT NULL DEFAULT 80,
            active INTEGER NOT NULL DEFAULT 1
        );
INSERT INTO "budgets" VALUES('bud_overall','overall',NULL,'monthly',1500000,80,1);
INSERT INTO "budgets" VALUES('bud_food','category','cat_food','monthly',400000,80,1);
CREATE TABLE categories (
            id TEXT PRIMARY KEY,
            name_en TEXT NOT NULL,
            name_th TEXT NOT NULL,
            kind TEXT NOT NULL,
            icon TEXT NOT NULL,
            color TEXT NOT NULL,
            is_system INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0,
            archived INTEGER NOT NULL DEFAULT 0
        );
INSERT INTO "categories" VALUES('cat_food','Food','อาหารและเครื่องดื่ม','spending','utensils','#f97316',1,1,0);
INSERT INTO "categories" VALUES('cat_transport','Transport & car','เดินทางและรถยนต์','spending','car','#06b6d4',1,2,0);
INSERT INTO "categories" VALUES('cat_necessities','Necessities','ของใช้จำเป็น','spending','shopping-basket','#eab308',1,3,0);
INSERT INTO "categories" VALUES('cat_shopping','Shopping','ช้อปปิ้ง','spending','shopping-bag','#ec4899',1,4,0);
INSERT INTO "categories" VALUES('cat_entertainment','Entertainment','บันเทิง','spending','film','#ef4444',1,5,0);
INSERT INTO "categories" VALUES('cat_home','Home & utilities','บ้านและสาธารณูปโภค','spending','home','#3b82f6',1,6,0);
INSERT INTO "categories" VALUES('cat_health','Health & wellness','สุขภาพ','spending','heart-pulse','#14b8a6',1,7,0);
INSERT INTO "categories" VALUES('cat_family','Family & pets','ครอบครัวและสัตว์เลี้ยง','spending','users','#a855f7',1,8,0);
INSERT INTO "categories" VALUES('cat_giving','Giving','ให้และทำบุญ','spending','gift','#8b5cf6',1,9,0);
INSERT INTO "categories" VALUES('cat_travel','Travel','ท่องเที่ยว','spending','plane','#0ea5e9',1,10,0);
INSERT INTO "categories" VALUES('cat_education','Education','การศึกษา','spending','graduation-cap','#6366f1',1,11,0);
INSERT INTO "categories" VALUES('cat_work','Work & business','งานและธุรกิจ','spending','briefcase','#d97706',1,12,0);
INSERT INTO "categories" VALUES('cat_invest','Save & invest','ออมและลงทุน','spending','trending-up','#84cc16',1,13,0);
INSERT INTO "categories" VALUES('cat_loans','Loans & cards','สินเชื่อและบัตรเครดิต','spending','credit-card','#64748b',1,14,0);
INSERT INTO "categories" VALUES('cat_other_spend','Other','อื่นๆ','spending','ellipsis','#94a3b8',1,15,0);
INSERT INTO "categories" VALUES('cat_salary','Salary','เงินเดือน','income','wallet','#22c55e',1,1,0);
INSERT INTO "categories" VALUES('cat_wages','Wages','ค่าจ้าง','income','hand-coins','#10b981',1,2,0);
INSERT INTO "categories" VALUES('cat_gifts_in','Gifts','ของขวัญ / โบนัส','income','gift','#84cc16',1,3,0);
INSERT INTO "categories" VALUES('cat_trade','Trade & business','ค้าขาย / ธุรกิจ','income','store','#14b8a6',1,4,0);
INSERT INTO "categories" VALUES('cat_cashback','Cashback','เงินคืน','income','rotate-ccw','#06b6d4',1,5,0);
INSERT INTO "categories" VALUES('cat_other_in','Other','อื่นๆ','income','ellipsis','#94a3b8',1,6,0);
INSERT INTO "categories" VALUES('cat_custom_0a1b2c3d','Pets','สัตว์เลี้ยง','spending','paw','#abcdef',0,16,0);
INSERT INTO "categories" VALUES('cat_custom_old','Old hobby','งานอดิเรกเก่า','spending','star','#123456',0,17,1);
CREATE TABLE debt_payments (
            id TEXT PRIMARY KEY,
            debt_id TEXT NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
            record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
            amount_satang INTEGER NOT NULL CHECK (amount_satang > 0),
            created_at TEXT NOT NULL
        );
INSERT INTO "debt_payments" VALUES('dpay_1','debt_lent','rec_pay_1',20000,'2026-11-20T06:00:00Z');
INSERT INTO "debt_payments" VALUES('dpay_2','debt_borrowed','rec_pay_2',40000,'2026-11-25T06:00:00Z');
CREATE TABLE debts (
            id TEXT PRIMARY KEY,
            record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
            person_id TEXT NOT NULL REFERENCES people(id),
            kind TEXT NOT NULL CHECK (kind IN ('lent', 'reimbursement', 'borrowed')),
            amount_satang INTEGER NOT NULL CHECK (amount_satang > 0),
            forgiven_at TEXT,
            photo_path TEXT,
            created_at TEXT NOT NULL
        );
INSERT INTO "debts" VALUES('debt_lent','rec_lent','person_friend','lent',50000,NULL,NULL,'2026-11-08T06:00:00Z');
INSERT INTO "debts" VALUES('debt_reimb','rec_reimb','person_friend','reimbursement',30000,NULL,NULL,'2026-11-09T06:00:00Z');
INSERT INTO "debts" VALUES('debt_borrowed','rec_borrowed','person_old','borrowed',100000,'2026-11-20T06:00:00Z','debts/borrowed.jpg','2026-11-15T06:00:00Z');
CREATE TABLE holding_checks (
            id TEXT PRIMARY KEY,
            holding_id TEXT NOT NULL,
            units TEXT NOT NULL,
            value_satang INTEGER,
            cost_satang INTEGER,
            local_date TEXT NOT NULL,
            set_at TEXT NOT NULL
        );
INSERT INTO "holding_checks" VALUES('hcheck_1','hold_index','10.5',1100000,1000000,'2026-11-10','2026-11-10T05:00:00Z');
INSERT INTO "holding_checks" VALUES('hcheck_2','hold_index','11',1150000,NULL,'2026-11-30','2026-11-30T09:00:00Z');
CREATE TABLE holdings (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            asset_class TEXT NOT NULL,
            market TEXT,
            name TEXT NOT NULL,
            symbol TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
INSERT INTO "holdings" VALUES('hold_index','allgold','fund',NULL,'กองทุนดัชนี','IDX','2026-11-10T05:00:00Z');
CREATE TABLE instrument_prices (
            instrument_key TEXT PRIMARY KEY,
            price_thb TEXT NOT NULL,
            price_as_of TEXT NOT NULL,
            fetched_at TEXT NOT NULL
        );
INSERT INTO "instrument_prices" VALUES('fund:IDX','104.50','2026-11-30','2026-11-30T09:00:00Z');
CREATE TABLE intake_receipts (
            id TEXT PRIMARY KEY,
            secret TEXT NOT NULL,
            kind TEXT NOT NULL CHECK (kind IN ('feedback','donation')),
            record_id TEXT,
            with_image INTEGER NOT NULL DEFAULT 0,
            sent_on TEXT NOT NULL,
            expires_on TEXT NOT NULL
        );
INSERT INTO "intake_receipts" VALUES('receipt_1','synthetic-secret','feedback',NULL,0,'2026-11-01','2027-05-01');
CREATE TABLE own_bank_accounts (
            account_id TEXT NOT NULL,
            last4 TEXT NOT NULL,
            pocket_id TEXT,
            seen_count INTEGER NOT NULL DEFAULT 1,
            first_seen_at TEXT NOT NULL,
            taught_by_hand INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (account_id, last4)
        );
INSERT INTO "own_bank_accounts" VALUES('baac','4321',NULL,3,'2026-10-01T08:00:00Z',0);
INSERT INTO "own_bank_accounts" VALUES('baac','9876','pocket_emergency',1,'2026-11-12T11:30:00Z',1);
CREATE TABLE payee_rules (
            id TEXT PRIMARY KEY,
            pattern TEXT NOT NULL UNIQUE,
            category_id TEXT NOT NULL,
            kind_override TEXT,
            hit_count INTEGER NOT NULL DEFAULT 1
        );
INSERT INTO "payee_rules" VALUES('seed_7-eleven','7-eleven','cat_food',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_cp_all','cp all','cat_food',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_starbucks','starbucks','cat_food',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_cafe_amazon','cafe amazon','cat_food',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_central_restaurants','central restaurants','cat_food',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_mk_restaurant','mk restaurant','cat_food',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_grabfood','grabfood','cat_food',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_lineman','lineman','cat_food',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_bangkok_smartcard','bangkok smartcard','cat_transport',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_bts','bts','cat_transport',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_mrt','mrt','cat_transport',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_bem','bem','cat_transport',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_ptt','ptt','cat_transport',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_bangchak','bangchak','cat_transport',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_grab','grab','cat_transport',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_bolt','bolt','cat_transport',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_shopee','shopee','cat_shopping',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_lazada','lazada','cat_shopping',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_lotus','lotus','cat_necessities',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_big_c','big c','cat_necessities',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_makro','makro','cat_necessities',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_netflix','netflix','cat_entertainment',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_spotify','spotify','cat_entertainment',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_youtube','youtube','cat_entertainment',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_major_cineplex','major cineplex','cat_entertainment',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_sf_cinema','sf cinema','cat_entertainment',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_mea','mea','cat_home',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_pea','pea','cat_home',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_mwa','mwa','cat_home',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_ais','ais','cat_home',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_true','true','cat_home',NULL,1);
INSERT INTO "payee_rules" VALUES('seed_dtac','dtac','cat_home',NULL,1);
INSERT INTO "payee_rules" VALUES('pr_thai','เซเว่น','cat_food',NULL,2);
INSERT INTO "payee_rules" VALUES('pr_custom','pet shop','cat_custom_0a1b2c3d',NULL,1);
CREATE TABLE people (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            contact_key TEXT,
            phone TEXT,
            note TEXT,
            photo_path TEXT,
            archived INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
INSERT INTO "people" VALUES('person_friend','สมชาย ใจดี','contact-key-1','0812345678','เพื่อนร่วมงาน',NULL,0,'2026-11-08T06:00:00Z');
INSERT INTO "people" VALUES('person_old','Alex',NULL,NULL,NULL,'people/alex.jpg',1,'2026-09-01T06:00:00Z');
CREATE TABLE pockets (
            id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            name TEXT NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0,
            archived INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            icon TEXT,
            color TEXT
        );
INSERT INTO "pockets" VALUES('pocket_emergency','baac','ออมฉุกเฉิน',1,0,'2026-10-01T08:00:00Z','piggy-bank','#22c55e');
INSERT INTO "pockets" VALUES('pocket_old','baac','Old pocket',2,1,'2026-09-01T08:00:00Z',NULL,NULL);
CREATE TABLE price_feed_files (
            asset_class TEXT PRIMARY KEY,
            checked_at TEXT NOT NULL,
            body TEXT
        );
INSERT INTO "price_feed_files" VALUES('fund','2026-11-30T09:00:00Z','{}');
CREATE TABLE record_claims (
            claim_key TEXT NOT NULL,
            record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
            amount_satang INTEGER NOT NULL,
            PRIMARY KEY (claim_key, record_id)
        );
INSERT INTO "record_claims" VALUES('card:kbank:line-7','rec_pocket_1',20000);
CREATE TABLE record_tags (
            record_id TEXT NOT NULL,
            tag_id TEXT NOT NULL,
            PRIMARY KEY (record_id, tag_id),
            FOREIGN KEY (record_id) REFERENCES records(id) ON DELETE CASCADE,
            FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
        );
INSERT INTO "record_tags" VALUES('rec_spend_1','tag_trip');
INSERT INTO "record_tags" VALUES('rec_spend_1','tag_gift');
INSERT INTO "record_tags" VALUES('rec_rent_posting','tag_rent');
CREATE TABLE records (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            amount_satang INTEGER NOT NULL,
            currency TEXT NOT NULL DEFAULT 'THB',
            local_date TEXT NOT NULL,
            local_time TEXT,
            account_id TEXT,
            category_id TEXT,
            payee_raw TEXT,
            payee_normalized TEXT,
            note TEXT,
            source TEXT NOT NULL DEFAULT 'manual',
            parse_status TEXT NOT NULL DEFAULT 'ok',
            is_reviewed INTEGER NOT NULL DEFAULT 1,
            category_confirmed INTEGER NOT NULL DEFAULT 0,
            recurring_rule_id TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        , pocket_id TEXT, to_account_id TEXT, to_pocket_id TEXT, counts_as_income INTEGER NOT NULL DEFAULT 1, sender_acct_last4 TEXT, receiver_acct_last4 TEXT, to_holding_id TEXT, units TEXT, out_of_budget INTEGER NOT NULL DEFAULT 0, adjusts_since TEXT);
INSERT INTO "records" VALUES('rec_spend_1','spending',15000,'THB','2026-11-03','10:05','baac','cat_food','Starbucks สยาม','starbucks',NULL,'slip','ok',1,1,NULL,'2026-11-03T03:05:00Z','2026-11-03T03:05:00Z',NULL,NULL,NULL,1,'4321',NULL,NULL,NULL,0,NULL);
INSERT INTO "records" VALUES('rec_income_1','income',3500000,'THB','2026-11-01',NULL,'baac','cat_salary','นายจ้าง',NULL,'เงินเดือนพฤศจิกายน','manual','ok',1,1,NULL,'2026-11-01T02:00:00Z','2026-11-01T02:00:00Z',NULL,NULL,NULL,1,NULL,NULL,NULL,NULL,0,NULL);
INSERT INTO "records" VALUES('rec_transfer_1','transfer',200000,'THB','2026-11-05',NULL,'baac',NULL,NULL,NULL,'ย้ายไปบัญชีอื่น','manual','ok',1,0,NULL,'2026-11-05T04:00:00Z','2026-11-05T04:00:00Z',NULL,'bay',NULL,1,NULL,NULL,NULL,NULL,0,NULL);
INSERT INTO "records" VALUES('rec_buy_1','transfer',1050000,'THB','2026-11-10',NULL,'baac',NULL,NULL,NULL,NULL,'manual','ok',1,0,NULL,'2026-11-10T05:00:00Z','2026-11-10T05:00:00Z',NULL,NULL,NULL,1,NULL,NULL,'hold_index','10.5',0,NULL);
INSERT INTO "records" VALUES('rec_adj_1','income',5000,'THB','2026-10-31',NULL,'baac',NULL,NULL,NULL,'Balance adjustment','balance_check','ok',1,0,NULL,'2026-10-31T16:00:00Z','2026-10-31T16:00:00Z',NULL,NULL,NULL,1,NULL,NULL,NULL,NULL,0,'2026-10-01');
INSERT INTO "records" VALUES('rec_rent_posting','spending',800000,'THB','2026-11-01',NULL,'baac','cat_home','เจ้าของห้อง','เจ้าของห้อง','ค่าเช่า','recurring','ok',1,1,'rule_rent','2026-11-01T01:00:00Z','2026-11-01T01:00:00Z',NULL,NULL,NULL,1,NULL,NULL,NULL,NULL,0,NULL);
INSERT INTO "records" VALUES('rec_pocket_1','spending',20000,'THB','2026-11-12','18:30','baac','cat_other_spend',NULL,NULL,NULL,'pdf_statement','ok',0,0,NULL,'2026-11-12T11:30:00Z','2026-11-12T11:45:00Z','pocket_emergency',NULL,NULL,1,'9876',NULL,NULL,NULL,0,NULL);
INSERT INTO "records" VALUES('rec_lent','spending',50000,'THB','2026-11-08',NULL,'baac','cat_other_spend','ยืมเพื่อน',NULL,NULL,'manual','ok',1,0,NULL,'2026-11-08T06:00:00Z','2026-11-08T06:00:00Z',NULL,NULL,NULL,1,NULL,NULL,NULL,NULL,0,NULL);
INSERT INTO "records" VALUES('rec_reimb','income',30000,'THB','2026-11-09',NULL,'baac','cat_other_in','คืนเงิน',NULL,NULL,'manual','ok',1,0,NULL,'2026-11-09T06:00:00Z','2026-11-09T06:00:00Z',NULL,NULL,NULL,1,NULL,NULL,NULL,NULL,0,NULL);
INSERT INTO "records" VALUES('rec_borrowed','income',100000,'THB','2026-11-15',NULL,'baac','cat_other_in','ยืมจากเพื่อน',NULL,NULL,'manual','ok',1,0,NULL,'2026-11-15T06:00:00Z','2026-11-15T06:00:00Z',NULL,NULL,NULL,1,NULL,NULL,NULL,NULL,0,NULL);
INSERT INTO "records" VALUES('rec_pay_1','income',20000,'THB','2026-11-20',NULL,'baac',NULL,NULL,NULL,NULL,'manual','ok',1,0,NULL,'2026-11-20T06:00:00Z','2026-11-20T06:00:00Z',NULL,NULL,NULL,1,NULL,NULL,NULL,NULL,0,NULL);
INSERT INTO "records" VALUES('rec_pay_2','spending',40000,'THB','2026-11-25',NULL,'baac',NULL,NULL,NULL,NULL,'manual','ok',1,0,NULL,'2026-11-25T06:00:00Z','2026-11-25T06:00:00Z',NULL,NULL,NULL,1,NULL,NULL,NULL,NULL,0,NULL);
CREATE TABLE recurring_rules (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            amount_satang INTEGER NOT NULL,
            category_id TEXT,
            account_id TEXT,
            note TEXT,
            payee_raw TEXT,
            tag_ids TEXT NOT NULL DEFAULT '[]',
            frequency TEXT NOT NULL,
            day_of_month INTEGER,
            next_run_date TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1
        , pocket_id TEXT, to_account_id TEXT, to_pocket_id TEXT, counts_as_income INTEGER NOT NULL DEFAULT 1);
INSERT INTO "recurring_rules" VALUES('rule_rent','spending',800000,'cat_home','baac','ค่าเช่า','เจ้าของห้อง','["tag_rent"]','monthly',1,'2026-12-01',1,NULL,NULL,NULL,1);
CREATE TABLE scanned_media (
            media_store_id TEXT PRIMARY KEY,
            scanned_at TEXT NOT NULL
        );
INSERT INTO "scanned_media" VALUES('media_1','2026-11-03T03:00:00Z');
CREATE TABLE scanned_months (
            year_month TEXT PRIMARY KEY
        );
INSERT INTO "scanned_months" VALUES('2026-11');
CREATE TABLE slip_corrections (
            record_id TEXT PRIMARY KEY REFERENCES records(id) ON DELETE CASCADE,
            detected_bank TEXT NOT NULL,
            corrected_to TEXT NOT NULL,
            corrected_at TEXT NOT NULL
        );
INSERT INTO "slip_corrections" VALUES('rec_spend_1','scb','kbank','2026-11-04T03:00:00Z');
CREATE TABLE slips (
            id TEXT PRIMARY KEY,
            record_id TEXT NOT NULL,
            media_store_id TEXT,
            content_sha256 TEXT NOT NULL UNIQUE,
            sending_bank TEXT,
            trans_ref TEXT,
            qr_raw TEXT,
            ocr_text TEXT,
            image_path TEXT,
            album_name TEXT,
            detected_bank TEXT,
            parsed_at TEXT NOT NULL,
            FOREIGN KEY (record_id) REFERENCES records(id) ON DELETE CASCADE
        );
INSERT INTO "slips" VALUES('slip_1','rec_spend_1','media_1','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','kbank','REF0001',NULL,'ocr sample','slips/slip_1.jpg','OpenJot','kbank','2026-11-03T03:06:00Z');
CREATE TABLE tags (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            color TEXT NOT NULL DEFAULT '#3b82f6',
            disabled INTEGER NOT NULL DEFAULT 0,
            sort_order INTEGER NOT NULL DEFAULT 0
        );
INSERT INTO "tags" VALUES('tag_trip','Trip','#3b82f6',0,1);
INSERT INTO "tags" VALUES('tag_gift','Gift','#ec4899',0,2);
INSERT INTO "tags" VALUES('tag_rent','ค่าเช่า','#14b8a6',0,3);
CREATE INDEX idx_records_date ON records(local_date DESC);
CREATE INDEX idx_records_kind ON records(kind);
CREATE INDEX idx_records_category ON records(category_id);
CREATE INDEX idx_records_account ON records(account_id);
CREATE UNIQUE INDEX idx_slips_bank_ref
            ON slips(sending_bank, trans_ref)
            WHERE sending_bank IS NOT NULL AND trans_ref IS NOT NULL;
CREATE INDEX idx_anchors_slot ON balance_anchors(account_id, pocket_id, set_at);
CREATE INDEX idx_holding_checks ON holding_checks(holding_id, set_at);
CREATE INDEX idx_debts_record ON debts(record_id);
CREATE INDEX idx_debts_person ON debts(person_id);
CREATE INDEX idx_debt_payments_debt ON debt_payments(debt_id);
CREATE INDEX idx_debt_payments_record ON debt_payments(record_id);
CREATE VIEW record_non_budget AS
        SELECT record_id, SUM(part) AS non_budget_satang FROM (
            -- A hand-marked spending record is wholly outside the budget (ADR 0019); its
            -- debts are part of that same amount, so they are not counted again below.
            SELECT r.id AS record_id, r.amount_satang AS part
            FROM records r
            WHERE r.kind = 'spending' AND r.out_of_budget = 1
            UNION ALL
            SELECT d.record_id AS record_id,
                   CASE WHEN d.forgiven_at IS NULL THEN d.amount_satang
                        ELSE MIN(d.amount_satang,
                                 COALESCE((SELECT SUM(p.amount_satang) FROM debt_payments p
                                           WHERE p.debt_id = d.id), 0))
                   END AS part
            FROM debts d JOIN records r ON r.id = d.record_id
            WHERE NOT (r.kind = 'spending' AND r.out_of_budget = 1)
            UNION ALL
            SELECT p.record_id, p.amount_satang
            FROM debt_payments p
            JOIN debts d ON d.id = p.debt_id
            JOIN records r ON r.id = p.record_id
            WHERE d.kind = 'borrowed'
              AND NOT (r.kind = 'spending' AND r.out_of_budget = 1)
        ) GROUP BY record_id;
COMMIT;
