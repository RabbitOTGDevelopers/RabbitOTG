/* Language support: English (default text in the HTML) and Traditional Chinese.
   - Static text: the English in index.html is the key; ZH below holds the Chinese. Missing keys fall back to English.
   - Text built by JavaScript goes through T('English', {vars}) and is marked data-t so it can be re-translated live.
   - Add a new string: write it in English in the HTML or in T(), then add its Chinese to ZH. */
const ZH = {
  /* navigation and hero */
  'Skip to content': '跳至主要內容',
  Home: '首頁',
  'Find Workers': '尋找幫手',
  'How It Works': '運作方式',
  'Become a Worker': '成為幫手',
  'Explore Jobs': '瀏覽工作',
  'About Us': '關於我們',
  'Log In': '登入',
  'Get Started': '立即開始',
  'Find Help Now': '立即尋找幫手',
  'On-demand help in Hong Kong': '香港即時幫手服務',
  'Need a Helping Hand? <em>RabbitOTG</em> Is Here.': '需要幫手？<em>RabbitOTG</em> 隨時候命。',
  'From party helpers to photographers, find the right people for your task. Tell our AI what you need or choose your workers yourself.':
    '從派對幫手到攝影師，為你的任務找到合適的人。告訴我們的 AI 你的需要，或自己挑選幫手。',
  'Earn with RabbitOTG': '加入 RabbitOTG 賺取收入',
  'What do you need help with?': '你需要什麼幫助？',
  Location: '地點',
  'Date and time': '日期及時間',
  'Find My Team': '尋找我的團隊',
  'I need two helpers for a birthday party.': '我需要兩位幫手協助舉辦生日派對。',
  'Find a photographer for this Saturday.': '為這個星期六尋找一位攝影師。',
  'I need three people to help me move.': '我需要三個人幫我搬屋。',
  'I need a cleaner for two hours.': '我需要一位清潔員，為期兩小時。',
  'This opens our AI assistant demo. It turns your request into a job post you can edit. No workers are contacted.':
    '這會開啟我們的 AI 助理示範，把你的需求整理成可編輯的工作帖文。不會聯絡任何幫手。',
  /* numbers */
  'Pre-launch': '正式推出前',
  'Registered workers': '已註冊幫手',
  'Tasks completed': '已完成任務',
  '{n} planned': '計劃 {n} 個',
  '9 planned': '計劃 9 個',
  'Service categories': '服務類別',
  'Cities covered': '涵蓋城市',
  'Campaign goal: 1,000 worker sign-ups': '活動目標：1,000 名幫手登記',
  'A target, not an achieved result. The bar fills only from verified sign-ups. Numbers read “Pre-launch” until we open.':
    '這只是目標，並非已達成的成績。進度條只會根據已核實的登記數目增加。正式推出前，數字會顯示為「正式推出前」。',
  /* service cards */
  'Help for every kind of task': '各類工作，都有人幫手',
  'Event Helpers': '活動幫手',
  'Parties, gatherings and celebrations.': '派對、聚會及慶祝活動。',
  'Learn more': '了解更多',
  'Elderly Caregiver': '長者照顧員',
  'Companionship, daily support and peace of mind.': '陪伴、日常支援，讓你安心。',
  Cleaning: '清潔',
  'Homes, offices and spaces.': '住宅、辦公室及各類空間。',
  'Moving & Lifting': '搬運及搬抬',
  'Relocation, heavy items and setup.': '搬遷、重物及安裝佈置。',
  /* updates */
  'Featured Updates': '最新消息',
  'Pre-launch news and ways to get involved': '推出前的消息及參與方式',
  'Help us reach 1,000 workers': '助我們達成 1,000 名幫手',
  'Our pre-launch goal. Join the waitlist.': '這是我們推出前的目標，歡迎加入候補名單。',
  'Join as a worker': '登記成為幫手',
  'Try the AI assistant': '試用 AI 助理',
  'See a task become a job post. Demonstration only.': '看看任務如何變成工作帖文。只供示範。',
  'Open the demo': '開啟示範',
  'Fair and safe by design': '設計公平、安全',
  'Skills, availability and job needs decide matches.': '配對只看技能、可工作時間及工作需要。',
  'How it works': '運作方式',
  /* worker network */
  'Our worker network': '我們的幫手網絡',
  'Helpers for every task': '每項工作都有合適幫手',
  'We are building our network. Goal: <b>1,000</b> worker sign-ups before launch. These are the kinds of helpers you will be able to hire.':
    '我們正在建立幫手網絡。推出前的目標是 <b>1,000</b> 名幫手登記。以下是你將可以聘請的幫手類型。',
  Photography: '攝影',
  'Events, portraits and products.': '活動、人像及產品攝影。',
  'Home Tutor': '家庭導師',
  'Personalized learning for every age.': '為不同年齡度身設計的學習。',
  /* reliable partner */
  'Your most reliable helping partner': '你最可靠的幫手夥伴',
  'ASK IN PLAIN WORDS': '用日常說話提問',
  'Tell the AI what you need. It asks only the questions that matter.': '告訴 AI 你的需要，它只會問重要的問題。',
  'CLEAR JOB POSTS': '清晰的工作帖文',
  'Every task becomes a summary you can edit and confirm.': '每項任務都會整理成摘要，供你修改及確認。',
  'FAIR MATCHING': '公平配對',
  'Workers are matched on skills, availability and job-related needs.': '幫手按技能、可工作時間及工作需要配對。',
  'HIRE YOUR WAY': '自己決定如何聘請',
  'Switch to manual hiring at any point and stay in control.': '隨時改用手動聘請，一切由你掌握。',
  /* explore more */
  'Explore more': '探索更多',
  'Become a worker': '成為幫手',
  'Choose your jobs, hours and area, and earn on your schedule.': '自己選擇工作、時間和地區，按自己的時間賺取收入。',
  'Learn more now': '立即了解',
  'Hire manually': '手動聘請',
  'Browse categories and build your own task without the AI.': '瀏覽類別，不用 AI 也能自行建立任務。',
  /* assistant */
  'AI task assistant': 'AI 任務助理',
  'Tell our AI what you need': '告訴我們的 AI 你的需要',
  'Describe your task in your own words. The assistant asks a few short questions and turns your answers into a job posting you can edit.':
    '用你自己的說話描述任務。助理會問幾個簡短問題，並把你的答案整理成可編輯的工作帖文。',
  'RabbitOTG assistant': 'RabbitOTG 助理',
  'Demonstration only: no real AI, matching or notifications': '僅供示範：沒有真正的 AI、配對或通知',
  'Start over': '重新開始',
  Close: '關閉',
  'Hi! I’m the RabbitOTG demo assistant. What do you need help with? You can type a request like “two helpers for my son’s birthday party”.':
    '你好！我是 RabbitOTG 示範助理。你需要什麼幫助？你可以輸入像「我兒子的生日派對需要兩位幫手」這樣的要求。',
  'Prefer to hire manually? Browse categories.': '想自己聘請？瀏覽各類別。',
  'Write a request, like “I need two helpers for a birthday party”':
    '輸入你的要求，例如：「我需要兩位幫手協助舉辦生日派對」',
  'Type your answer here': '在此輸入你的答案',
  'Your message': '你的訊息',
  'Send message': '傳送訊息',
  /* manual hiring */
  'Pick a category, describe the task and set your budget. You stay in control of every detail.':
    '選擇類別、描述任務並設定預算，每個細節都由你掌握。',
  'Events and Parties': '活動及派對',
  'Setup, hosting, helpers': '佈置、主持、幫手',
  'Photo and video': '相片及影片',
  'Homes and venues': '住宅及場地',
  'Moving and Lifting': '搬運及搬抬',
  'Packing and carrying': '打包及搬運',
  'Delivery and Errands': '送貨及跑腿',
  'Pick-ups and drop-offs': '取件及送件',
  Hospitality: '餐飲接待',
  'Waiters, catering help': '侍應、餐飲幫手',
  'Retail Assistance': '零售協助',
  'Shop cover': '店舖補人',
  'Home Assistance': '家居協助',
  'Odd jobs, tutoring, elder care': '雜務、補習、長者照顧',
  'Other Services': '其他服務',
  'Anything lawful and short-term': '任何合法的短期工作',
  'Create a task': '建立任務',
  'Create a task: {cat}': '建立任務：{cat}',
  'Workers needed': '所需幫手人數',
  'Hours per worker': '每人工作時數',
  'Budget per worker (HK$/hour)': '每人預算（港幣／小時）',
  'What should workers do?': '幫手需要做什麼？',
  'Preview job post': '預覽工作帖文',
  'Where is the task?': '任務在哪裡？',
  Optional: '選填',
  'e.g. Kowloon Tong': '例如：九龍塘',
  /* how it works */
  'Describe the task': '描述任務',
  'Chat with the assistant or fill in a short form. Either way you end with a clear job post.':
    '與助理對話，或填寫簡短表格，最終都會得到一份清晰的工作帖文。',
  'Confirm the details': '確認詳情',
  'Review the full description, edit anything, then publish when it looks right.':
    '檢查完整內容、按需修改，確認無誤後才發佈。',
  'Workers respond': '幫手回應',
  'Nearby workers who are available can accept. You compare profiles and offers.':
    '附近有空的幫手可以接受任務，你可以比較他們的資料和報價。',
  'Get it done': '完成工作',
  'Coordinate in the app, finish the job, then rate each other.': '在應用程式內協調、完成工作，然後互相評分。',
  'Safety first: tasks involving illegal, unsafe or age-restricted work are flagged. Workers are matched on skills, availability and job-related needs, never on gender by default.':
    '安全第一：涉及違法、不安全或有年齡限制的工作會被標示。幫手按技能、可工作時間及工作需要配對，預設不會按性別配對。',
  /* workers */
  'Earn on your own schedule': '按自己的時間賺取收入',
  'Pick the jobs, hours and areas that suit you. Join the first 1,000 workers and help shape RabbitOTG before launch.':
    '選擇適合你的工作、時間和地區。加入首批 1,000 名幫手，在正式推出前一起塑造 RabbitOTG。',
  'Choose tasks near you': '選擇你附近的任務',
  'Set your own availability': '自訂可工作時間',
  'Build a profile and reviews over time': '逐步建立個人檔案及評價',
  'Join the worker waitlist': '加入幫手候補名單',
  Name: '姓名',
  Email: '電郵',
  City: '城市',
  'Main skill': '主要技能',
  'Events and parties': '活動及派對',
  'Moving and lifting': '搬運及搬抬',
  'Delivery and errands': '送貨及跑腿',
  Other: '其他',
  'Join the waitlist': '加入候補名單',
  'Demo form: nothing is sent or stored yet.': '示範表格：目前不會傳送或儲存任何資料。',
  'Thanks! This is a demo, so nothing was saved. Real sign-ups will count toward the goal at launch.':
    '多謝！這只是示範，所以沒有儲存任何資料。正式推出後，真正的登記才會計入目標。',
  'Please add your name and a valid email.': '請輸入姓名及有效的電郵地址。',
  /* jobs, about, footer */
  'Explore jobs': '瀏覽工作',
  'Live job listings will appear here after launch. Until then, these are the kinds of tasks RabbitOTG is built for.':
    '正式推出後，這裡會顯示最新的職位。在此之前，以下是 RabbitOTG 為你而設的各類工作。',
  'Birthday and private events': '生日及私人活動',
  'Photography and video': '攝影及錄影',
  'Moving and packing': '搬運及打包',
  'Event setup': '活動佈置',
  'Waiters and catering': '侍應及餐飲',
  'Shop assistance': '店舖協助',
  Tutoring: '補習',
  'About RabbitOTG': '關於 RabbitOTG',
  'We connect people who need short-term help with people who want flexible work. No testimonials or ratings are shown yet because we have not launched. We will only publish real, verified numbers.':
    '我們連繫需要短期幫手的人，以及想要彈性工作的人。由於尚未推出，目前不會顯示任何推薦或評分。我們只會公佈真實、經核實的數字。',
  'On-demand help. Wherever life takes you.': '即時幫手，伴你走到哪裡。',
  'Pre-launch preview. Statistics and AI matching are not live.': '推出前預覽。統計數字及 AI 配對尚未啟用。',
  /* labels read by screen readers and image descriptions */
  Main: '主選單',
  Language: '語言',
  'RabbitOTG home': 'RabbitOTG 首頁',
  'Open menu': '開啟選單',
  'Start a task': '開始任務',
  'Example requests': '示例要求',
  'Platform numbers': '平台數字',
  'Worker sign-ups toward campaign goal': '幫手登記人數（相對活動目標）',
  'Featured updates': '最新消息',
  'Previous update': '上一則消息',
  'Next update': '下一則消息',
  'Open the AI assistant': '開啟 AI 助理',
  "Five RabbitOTG helpers in blue uniforms walk along Hong Kong's harbour carrying drinks, a camera, cleaning supplies and a parcel":
    '五位身穿藍色制服的 RabbitOTG 幫手沿着香港海濱漫步，手提飲品、相機、清潔用品和包裹',
  'Blue event table with balloons, serving trays and a rabbit sign': '藍色活動桌，擺放氣球、餐盤和兔子標牌',
  'Wheelchair with a folded blanket and a blue heart': '輪椅配摺好的毛毯和藍色心形',
  'Cleaning bucket with spray bottles and a mop': '清潔桶、噴霧瓶和地拖',
  'Branded blue van with boxes on a hand truck': '印有品牌標誌的藍色貨車，旁邊是載着紙箱的手推車',
  'Blue RabbitOTG polo shirt and cap, a handheld radio and an event badge':
    '藍色 RabbitOTG 恤衫和鴨舌帽、對講機及活動證',
  'Camera with a camera bag and lenses': '相機、相機袋和鏡頭',
  'Cleaning bucket with spray bottles, a vacuum cleaner, a mop and folded cloths':
    '清潔桶、噴霧瓶、吸塵機、地拖和摺好的抹布',
  'Wheelchair with a folded blanket and a heart': '輪椅配摺好的毛毯和心形',
  'Graduation cap on a stack of books with a pencil holder': '疊起的書本上放着畢業帽，旁邊是筆筒',
  'Smiling worker in a cap looking into the distance at dusk, with a sign-up icon':
    '黃昏時戴鴨舌帽的微笑幫手望向遠方，旁邊是登記圖示',
  'Laptop in a dim office showing a task list, with a clipboard icon':
    '昏暗辦公室內的手提電腦顯示任務清單，旁邊是記事板圖示',
  'Learn more about Event Helpers': '了解更多：活動幫手',
  'Learn more about Elderly Caregiver': '了解更多：長者照顧員',
  'Learn more about Cleaning': '了解更多：清潔',
  'Learn more about Moving & Lifting': '了解更多：搬運及搬抬',
  'Learn more about Photography': '了解更多：攝影',
  'Learn more about Home Tutor': '了解更多：家庭導師',
  /* ---- strings built by JavaScript ---- */
  Photographer: '攝影師',
  'Party setup and decoration': '派對佈置及裝飾',
  'Serving food and drinks': '供應餐飲',
  'General event helper': '一般活動幫手',
  'What kind of help do you need? Pick all that apply, then tap Done.': '你需要哪一類幫助？可多選，完成後按「完成」。',
  Done: '完成',
  'How many workers in total?': '一共需要多少位幫手？',
  'Where will the work take place?': '工作在哪裡進行？',
  'Which day do you need them? Type it (for example “this Saturday” or “12 Dec”) or pick one.':
    '你需要他們哪一天來？可以直接輸入（例如「這個星期六」或「12月12日」），也可以點選。',
  Today: '今天',
  Tomorrow: '明天',
  'This Saturday': '本星期六',
  'Pick a date': '選擇日期',
  'What time should they arrive, and when do you expect to finish? (for example 2pm to 6pm)':
    '他們幾點到達？預計幾點完成？（例如下午2時至6時）',
  'How many hours will each person work?': '每人需要工作多少小時？',
  '{n} hours': '{n} 小時',
  'What is your total budget in HK$? Type a number, or skip if unsure.':
    '你的總預算是多少港幣？請輸入數字，不確定可略過。',
  Skip: '略過',
  'Will the job involve lifting heavy objects or other physical work?': '這份工作需要搬抬重物或其他體力勞動嗎？',
  'No heavy lifting': '不需搬重物',
  'Light lifting': '輕度搬抬',
  'Heavy lifting': '重度搬抬',
  'What exactly should the workers do?': '幫手具體需要做什麼？',
  'Anything else workers should know? Equipment, dress code or experience needed.':
    '還有什麼需要讓幫手知道？例如器材、服裝要求或所需經驗。',
  'Nothing else': '沒有其他',
  'I can’t help set up that task. RabbitOTG only supports lawful, safe work. You can describe a different task or hire manually.':
    '我無法協助建立這個任務。RabbitOTG 只支援合法而安全的工作。你可以描述另一項任務，或改用手動聘請。',
  'Got it. I picked up some details from your request. I’ll ask only about what is missing, one question at a time, and you can change any answer at the end.':
    '明白了。我已從你的要求中整理出部分資料，只會詢問缺少的部分，每次一條問題，最後你可以修改任何答案。',
  'Thanks. I’ll turn this into a job post, one question at a time. You can change any answer at the end.':
    '謝謝。我會一次問一條問題，把內容整理成工作帖文，最後你可以修改任何答案。',
  'Please enter a number, like 800, or tap Skip.': '請輸入數字，例如 800，或按「略過」。',
  Roles: '職位',
  Workers: '人數',
  Date: '日期',
  Time: '時間',
  'Hours each': '每人時數',
  'Total budget (HK$)': '總預算（港幣）',
  'Physical demands': '體力要求',
  Responsibilities: '工作職責',
  Notes: '備註',
  'Your task summary': '你的任務摘要',
  'Editable. Estimates are not quotes.': '可修改。估算不等於報價。',
  'That works out to about HK${r} per worker per hour. Low rates can be hard to fill. Consider a higher budget or fewer hours.':
    '即每位幫手每小時約 HK${r}。偏低的報酬可能較難找到人，建議提高預算或減少工作時數。',
  'About HK${r} per worker per hour. We can’t promise availability until workers respond.':
    '每位幫手每小時約 HK${r}。在幫手回應之前，我們不能保證有人可以接受。',
  'No price estimate yet: we need more pricing data.': '暫時沒有價格估算：我們需要更多價格資料。',
  'Edit Details': '修改詳情',
  'Save as Draft': '儲存為草稿',
  'Draft saved in this page only (demo).': '草稿只儲存在此頁面（示範）。',
  'Full job description': '完整工作說明',
  '{cnt} worker(s) for: {svc}. {loc}, {date}, {time} ({hrs}h each). Budget: {bud}. {phys} Tasks: {resp}. {notes}':
    '需要 {cnt} 位幫手：{svc}。{loc}，{date}，{time}（每人 {hrs} 小時）。預算：{bud}。{phys} 工作內容：{resp}。{notes}',
  'to be agreed': '待商議',
  'from {t}': '由 {t} 起',
  'I confirm these details are correct': '我確認以上資料正確',
  'Confirm and publish': '確認並發佈',
  'Tick the box to confirm first.': '請先勾選確認。',
  'Demo only: nothing was published and no workers were notified.': '僅供示範：沒有發佈任何內容，亦沒有通知任何幫手。',
  'Estimated total: HK${n} (an estimate, not a confirmed quote).': '估算總額：HK${n}（只是估算，並非確認報價）。',
  'No price estimate: add an hourly budget to see one.': '沒有價格估算：輸入每小時預算即可查看。',
  '{cat}: {n} worker(s), {h}h each': '{cat}：{n} 位幫手，每人 {h} 小時',
  'Location not set': '未設定地點',
  'date not set': '未設定日期',
  'No description yet.': '暫時沒有說明。',
  'Demo preview: not published.': '示範預覽：未發佈。',
  'RabbitOTG connects people who need short-term help with people who want flexible work in Hong Kong. Pre-launch preview.':
    'RabbitOTG 連繫香港需要短期幫手的人，以及想要彈性工作的人。推出前預覽。',
  /* ---- registration page, milestone, privacy statement ---- */
  'Preview mode: counted in this browser only': '預覽模式：只在此瀏覽器內計算',
  'Worker milestone': '幫手目標進度',
  'workers registered': '名幫手已登記',
  'Register as a worker': '登記成為幫手',
  'It takes about 4 minutes. Keep your mobile number handy.': '大約需要 4 分鐘。請準備好你的手機號碼。',
  'Worker registration': '幫手登記',
  'Join RabbitOTG as a worker': '加入 RabbitOTG 成為幫手',
  'Pick the jobs, hours and areas that suit you. Register once and be among the first 1,000 workers when we open.':
    '選擇適合你的工作、時間和地區。只需登記一次，開張時就是首批 1,000 名幫手之一。',
  'Takes about 4 minutes.': '大約需要 4 分鐘。',
  'Your details are used only to verify you and to contact you about work. If you give your HKID, it is stored encrypted.':
    '你的資料只用於核實你的身份及就工作事宜聯絡你。如你提供香港身份證號碼，會加密儲存。',
  'Registering does not guarantee jobs or income. We will contact you before we open.':
    '登記並不保證有工作或收入。我們會在開張前聯絡你。',
  'Preview mode.': '預覽模式。',
  'Nothing you enter here is sent, saved or counted. Connect the backend to go live.':
    '你在這裡輸入的內容不會被傳送、儲存或計算。連接後端後才會正式運作。',
  'About you': '關於你',
  'We use these details to confirm who you are.': '我們會用這些資料確認你的身份。',
  'Full name (as on your ID)': '全名（與身份證明文件相同）',
  'English letters, as printed on your identity document.': '請用英文字母，與身份證明文件上的印刷相同。',
  'Chinese name (optional)': '中文姓名（選填）',
  'HKID number': '香港身份證號碼',
  'HKID number (optional)': '香港身份證號碼（選填）',
  'You can leave this blank for now. We may ask for it later, only if we need to verify you for a job. If you give it, it is stored encrypted.':
    '你可以暫時留空。只有在工作前需要核實你的身份時，我們日後才可能向你索取。如你提供，會加密儲存。',
  'Not provided': '未提供',
  'Date of birth': '出生日期',
  'You must be 18 or older to register.': '你必須年滿 18 歲才可登記。',
  'Mobile number': '手機號碼',
  'A Hong Kong number with 8 digits. We use it to contact you.': '8 位數字的香港號碼，我們會用它聯絡你。',
  'I use WhatsApp on this number': '我用這個號碼使用 WhatsApp',
  'Email address': '電郵地址',
  'District of residence': '居住地區',
  'Your work': '你的工作',
  'Tell us what you can do. You can add more later.': '告訴我們你能做什麼，之後可以再補充。',
  'What kind of work can you do?': '你可以做哪類工作？',
  'Choose at least one.': '請至少選擇一項。',
  'Your experience': '你的經驗',
  'Languages you speak': '你會說的語言',
  'Tell us about your experience (optional)': '簡單介紹你的經驗（選填）',
  'Your availability': '你的可工作時間',
  'Choose when and where you can work.': '選擇你可以工作的時間和地點。',
  'Days you can work': '可工作的日子',
  'Times of day': '可工作的時段',
  'Hours you can work each week': '每星期可工作時數',
  'You can start': '可開始工作的時間',
  'Where can you work?': '你可以在哪裡工作？',
  'Anywhere in Hong Kong': '香港任何地方',
  'Expected hourly rate in HK$ (optional)': '期望時薪（港幣，選填）',
  'You can change this later. It does not promise any pay.': '之後可以修改。這並不代表任何保證的薪酬。',
  'Safety and consent': '安全及同意',
  'Check your details, add an emergency contact and confirm.': '核對你的資料、填寫緊急聯絡人並確認。',
  'Emergency contact name': '緊急聯絡人姓名',
  'Emergency contact mobile': '緊急聯絡人手機',
  'I am legally allowed to work in Hong Kong.': '我依法可以在香港工作。',
  'The information I gave is true and complete.': '我提供的資料真實而完整。',
  'I have read the Personal Information Collection Statement. I agree that RabbitOTG may collect and use my personal details to verify my identity and to contact me about work.':
    '我已閱讀《收集個人資料聲明》，並同意 RabbitOTG 收集和使用我的個人資料，用以核實我的身份及就工作事宜聯絡我。',
  'Read the statement': '閱讀聲明',
  'Send me RabbitOTG updates (optional).': '向我發送 RabbitOTG 的最新消息（選填）。',
  'Leave this field empty': '請留空此欄',
  Back: '上一步',
  Continue: '繼續',
  'You are registered': '你已成功登記',
  'Your reference': '你的參考編號',
  'We will contact you on the mobile number you gave, before we open.': '開張前，我們會透過你提供的手機號碼聯絡你。',
  'We will check your identity and right to work before we offer any job.':
    '在提供任何工作之前，我們會先核實你的身份及工作資格。',
  'Keep your reference number. You can use it if you need to contact us.': '請保留你的參考編號，聯絡我們時可以使用。',
  'Share on WhatsApp': '分享到 WhatsApp',
  'Copy link': '複製連結',
  'Back to the home page': '返回首頁',
  'Draft text, waiting for legal review.': '草擬文本，待法律審閱。',
  'Privacy and data statement': '私隱及資料聲明',
  'This explains what personal data RabbitOTG collects when you register as a worker, why we collect it, and your rights under the Personal Data (Privacy) Ordinance of Hong Kong.':
    '本聲明說明 RabbitOTG 在你登記成為幫手時收集哪些個人資料、收集原因，以及你根據香港《個人資料（私隱）條例》享有的權利。',
  'Personal Information Collection Statement': '收集個人資料聲明',
  'Privacy and data': '私隱及資料',
  'Worker registrations toward the goal': '幫手登記人數（相對目標）',
  'Registration progress': '登記進度',
  'e.g. CHAN Tai Man': '例如：CHAN Tai Man',
  Day: '日',
  Month: '月',
  Year: '年',
  Footer: '頁尾',
  'Be the first to register.': '成為第一位登記的人。',
  'Choose your district': '選擇你的地區',
  'Central and Western': '中西區',
  'Wan Chai': '灣仔區',
  Eastern: '東區',
  Southern: '南區',
  'Yau Tsim Mong': '油尖旺區',
  'Sham Shui Po': '深水埗區',
  'Kowloon City': '九龍城區',
  'Wong Tai Sin': '黃大仙區',
  'Kwun Tong': '觀塘區',
  'Kwai Tsing': '葵青區',
  'Tsuen Wan': '荃灣區',
  'Tuen Mun': '屯門區',
  'Yuen Long': '元朗區',
  North: '北區',
  'Tai Po': '大埔區',
  'Sha Tin': '沙田區',
  'Sai Kung': '西貢區',
  Islands: '離島區',
  Choose: '請選擇',
  'Under 10 hours': '少於 10 小時',
  '10 to 20 hours': '10 至 20 小時',
  '20 to 30 hours': '20 至 30 小時',
  'More than 30 hours': '超過 30 小時',
  'Right away': '即時',
  'Within 2 weeks': '2 星期內',
  'Within 1 month': '1 個月內',
  Later: '稍後',
  January: '1月',
  February: '2月',
  March: '3月',
  April: '4月',
  May: '5月',
  June: '6月',
  July: '7月',
  August: '8月',
  September: '9月',
  October: '10月',
  November: '11月',
  December: '12月',
  'Hospitality and catering': '餐飲接待及外燴',
  'Retail assistance': '零售協助',
  'Home assistance': '家居協助',
  'Elderly care': '長者照顧',
  'No experience yet': '暫時沒有經驗',
  'Under 1 year': '少於 1 年',
  '1 to 3 years': '1 至 3 年',
  'More than 3 years': '超過 3 年',
  Cantonese: '廣東話',
  Mandarin: '普通話',
  Mon: '週一',
  Tue: '週二',
  Wed: '週三',
  Thu: '週四',
  Fri: '週五',
  Sat: '週六',
  Sun: '週日',
  'Morning (7am to 12pm)': '上午（早上7時至中午12時）',
  'Afternoon (12pm to 6pm)': '下午（中午12時至下午6時）',
  'Evening (6pm to 10pm)': '晚上（下午6時至晚上10時）',
  'Late night (10pm to 7am)': '深夜（晚上10時至早上7時）',
  'Enter your name in English letters, as on your ID.': '請用英文字母輸入你的姓名，與身份證明文件相同。',
  'Enter a valid HKID number, like A123456(7).': '請輸入有效的香港身份證號碼，例如 A123456(7)。',
  'Choose your date of birth.': '請選擇你的出生日期。',
  'Enter a Hong Kong mobile number with 8 digits.': '請輸入 8 位數字的香港手機號碼。',
  'Enter a valid email address.': '請輸入有效的電郵地址。',
  'Choose your district.': '請選擇你的居住地區。',
  'Please fix the highlighted fields.': '請修正標示的欄位。',
  'This HKID number does not look right. Check the last digit.': '這個身份證號碼似乎不正確，請檢查最後一個數字。',
  'Choose at least one type of work.': '請至少選擇一類工作。',
  'Choose your experience.': '請選擇你的經驗。',
  'Choose at least one language.': '請至少選擇一種語言。',
  'Choose at least one day.': '請至少選擇一天。',
  'Choose at least one time of day.': '請至少選擇一個時段。',
  'Choose your weekly hours.': '請選擇每星期可工作時數。',
  'Choose when you can start.': '請選擇可開始工作的時間。',
  'Choose at least one district, or tick “Anywhere in Hong Kong”.': '請至少選擇一個地區，或剔選「香港任何地方」。',
  'Enter a rate between 1 and 2000, or leave it empty.': '請輸入 1 至 2000 之間的時薪，或留空。',
  'Submit registration': '提交登記',
  'Submitting…': '提交中…',
  'Check your details': '核對你的資料',
  Edit: '修改',
  Work: '工作',
  Languages: '語言',
  Availability: '可工作時間',
  'Enter your emergency contact name.': '請輸入緊急聯絡人姓名。',
  'Please tick this box to continue.': '請剔選此項才能繼續。',
  'Use a different number from your own.': '請使用與你自己不同的號碼。',
  /* email code on the registration form */
  'Send code': '發送驗證碼',
  'Send again': '再次發送',
  'Send again in {n} s': '{n} 秒後可再次發送',
  'Please wait a moment before asking for a new code.': '請稍等一會，再要求新的驗證碼。',
  'We could not check that you are not a robot. Please try again.': '我們未能確認你不是機械人，請再試一次。',
  Confirm: '確認',
  'Code from the email': '電郵中的驗證碼',
  'Email address confirmed.': '電郵地址已確認。',
  'We email you a 6-digit code to confirm this address. You will use the same email to sign in to the RabbitOTG Partner app.':
    '我們會向這個電郵地址發送 6 位數字驗證碼作確認。你之後會用同一個電郵登入 RabbitOTG Partner 應用程式。',
  'Confirm your email address: tap “Send code”, then enter the code from the email.':
    '請確認你的電郵地址：點按「發送驗證碼」，然後輸入電郵中的驗證碼。',
  'That code is not right. Check the email and try again.': '驗證碼不正確。請檢查電郵後再試一次。',
  'This code no longer works. Tap “Send again” for a new one.': '這個驗證碼已失效。請點按「再次發送」取得新的驗證碼。',
  'This email address is already registered. If this is a mistake, please contact us.':
    '這個電郵地址已登記。如果這是錯誤，請聯絡我們。',
  'We could not send the email right now. Please try again in a few minutes.': '暫時無法發送電郵，請過幾分鐘再試。',
  'Preview mode: no email is sent. Use the code 123456.': '預覽模式：不會發送電郵。請使用驗證碼 123456。',
  'We sent a code to {email}. It works for 10 minutes. If you cannot find it, check your spam folder.':
    '我們已將驗證碼發送到 {email}，10 分鐘內有效。如果找不到，請查看垃圾郵件資料夾。',
  'Enter the 6-digit code from the email.': '請輸入電郵中的 6 位數字驗證碼。',
  'This HKID number, mobile number or email address is already registered. If this is a mistake, please contact us.':
    '這個身份證號碼、手機號碼或電郵地址已登記。如果這是錯誤，請聯絡我們。',
  'Please confirm your email address again: send a new code on the first step.':
    '請再次確認你的電郵地址：在第一步發送新的驗證碼。',
  /* customer sign-up and FPS (2026-11-10) */
  'Sign Up': '註冊',
  'Need help instead?': '想找人幫手？',
  'Sign up as a customer': '註冊成為客戶',
  'FPS details for payment (optional)': '收款用轉數快資料（選填）',
  'We pay you by FPS after each completed job. You can add or change this later in the RabbitOTG Partner app.':
    '每完成一份工作，我們會以轉數快付款給你。你之後可以在 RabbitOTG Partner 應用程式加入或更改。',
  'FPS ID, mobile number or email': '轉數快識別碼、手機號碼或電郵',
  'Enter an FPS ID (7 or 9 digits), a Hong Kong mobile number or an email, or leave it empty.':
    '請輸入轉數快識別碼（7 或 9 位數字）、香港手機號碼或電郵，或留空。',
  'FPS for payment': '收款轉數快',
  'Customer sign-up': '客戶註冊',
  'Sign up to hire help': '註冊以聘請幫手',
  'Create your free account now. When the RabbitOTG app opens, sign in with the same email and post your first task.':
    '立即免費建立帳戶。RabbitOTG 應用程式推出後，用同一個電郵登入，即可發布你的第一個任務。',
  'Takes about 1 minute.': '大約需要 1 分鐘。',
  'We use your details only to run your account and your tasks.': '你的資料只會用於處理你的帳戶及任務。',
  'The app is not open yet. Signing up does not book any help and costs nothing.':
    '應用程式尚未推出。註冊不會預約任何幫手，亦不收取任何費用。',
  'Want to earn with RabbitOTG instead?': '想在 RabbitOTG 賺取收入？',
  'Your account': '你的帳戶',
  'You will use this email to sign in to the RabbitOTG app.': '你會用這個電郵登入 RabbitOTG 應用程式。',
  'Your name': '你的名字',
  'Enter your name.': '請輸入你的名字。',
  'We email you a 6-digit code to confirm this address.': '我們會向這個電郵地址發送 6 位數字驗證碼作確認。',
  'A Hong Kong number with 8 digits, so we can reach you about your tasks.':
    '8 位數字的香港號碼，方便我們就你的任務聯絡你。',
  'I have read the Personal Information Collection Statement. I agree that RabbitOTG may use my details to run my account and my tasks.':
    '我已閱讀《收集個人資料聲明》。我同意 RabbitOTG 使用我的資料處理我的帳戶及任務。',
  'Email me when the app is ready (optional).': '應用程式推出時以電郵通知我（選填）。',
  'Create my account': '建立我的帳戶',
  'Creating your account…': '正在建立你的帳戶…',
  'Your account is ready': '你的帳戶已準備好',
  'When the RabbitOTG app is available, sign in with {email}. You will not need to fill this in again.':
    'RabbitOTG 應用程式推出後，請用 {email} 登入。你不需要再次填寫這些資料。',
  'The RabbitOTG app is not available yet. If you ticked the box, we will email you when it is.':
    'RabbitOTG 應用程式尚未推出。如你剔選了通知，我們會在推出時以電郵通知你。',
  'In the app, tell our assistant what you need, and it fills in the task for you.':
    '在應用程式中告訴我們的助理你需要甚麼，它會幫你填好任務。',
  'When you post a task, the price is only held on your card. It is taken after the job is done and you confirm it.':
    '發布任務時，款項只會暫時預留在你的信用卡上，待工作完成並由你確認後才會扣款。',
  'Want to earn too?': '也想賺取收入？',
  'This email already has a RabbitOTG account. When the app is available, sign in with it.':
    '這個電郵已有 RabbitOTG 帳戶。應用程式推出後，請用它登入。',
  'Please confirm your email address again: send a new code.': '請再次確認你的電郵地址：發送新的驗證碼。',
  'Sign-up is not available yet. Please try again later.': '暫時未能註冊，請稍後再試。',
  'If you sign up as a customer: your name, email address, mobile number and consents, and later the tasks you post and your messages with helpers.':
    '如你註冊成為客戶：你的姓名、電郵地址、手機號碼及你的同意，之後亦包括你發布的任務及你與幫手的訊息。',
  "To pay workers for completed jobs, and to run customers' accounts and tasks.":
    '向完成工作的幫手付款，以及處理客戶的帳戶及任務。',
  'We could not reach the server. Your answers are still here. Please try again.':
    '無法連接伺服器。你的答案仍然保留，請再試一次。',
  'Too many attempts. Please try again later.': '嘗試次數過多，請稍後再試。',
  'Something went wrong. Please check your details and try again.': '出現問題。請檢查你的資料，然後再試一次。',
  'Thank you. You are one of {n} workers registered so far.': '多謝你。到目前為止，已有 {n} 名幫手登記，你是其中之一。',
  'Thank you. Your registration has been received.': '多謝你，我們已收到你的登記。',
  'This is a preview, so nothing was saved or sent.': '這只是預覽，所以沒有儲存或傳送任何資料。',
  'Join me as a worker on RabbitOTG: {url}': '一起加入 RabbitOTG 成為幫手：{url}',
  'Link copied.': '已複製連結。',
  'Copy this link: {url}': '請複製這個連結：{url}',
  'Contact us at {email}.': '請電郵至 {email} 聯絡我們。',
  'We reached {goal} workers. Thank you!': '我們已達到 {goal} 名幫手，多謝大家！',
  '{left} more workers to reach our goal.': '還需要 {left} 名幫手就達到目標。',
  'Live count': '即時人數',
  'Who we are': '我們是誰',
  'RabbitOTG (Rabbit On The Go) is an on-demand part-time work platform for Hong Kong. We are responsible for the personal data you give us when you register as a worker or sign up as a customer.':
    'RabbitOTG（Rabbit On The Go）是為香港而設的即時兼職工作平台。你登記成為幫手或註冊成為客戶時提供的個人資料，由我們負責處理。',
  'What we collect': '我們收集什麼',
  'If you register as a worker: your name, date of birth, mobile number, email address, district, skills, languages, availability, expected hourly rate, a short description, an emergency contact, and your consents. If you choose to give them, your HKID number and your FPS details for payment.':
    '如你登記成為幫手：你的姓名、出生日期、手機號碼、電郵地址、居住地區、技能、語言、可工作時間、期望時薪、簡短自我介紹、緊急聯絡人，以及你的同意。如你選擇提供，亦包括你的香港身份證號碼及用於付款的轉數快資料。',
  'Why we collect it': '收集原因',
  'To confirm your identity and right to work before we offer you jobs.':
    '在向你提供工作之前，確認你的身份及工作資格。',
  'To contact you about RabbitOTG and about work.': '就 RabbitOTG 及工作事宜聯絡你。',
  'To match you with tasks by skills, availability and area.': '按技能、可工作時間及地區為你配對任務。',
  'To keep workers and customers safe.': '保障幫手及客戶的安全。',
  'To confirm your email address with a one-time code, and to let you sign in to our apps with it.':
    '以一次性驗證碼確認你的電郵地址，並讓你用它登入我們的應用程式。',
  'To count registrations toward our public goal. Only the total number is shown, never personal data.':
    '計算公開目標的登記人數。只會顯示總人數，絕不顯示個人資料。',
  'Your HKID number': '你的香港身份證號碼',
  'Giving your HKID number is optional when you register. We may ask for it later, only if we need to verify who you are before a job. If you give it, it is stored encrypted and shown only in masked form. Only authorised staff can see it. We do not copy your ID card.':
    '登記時提供香港身份證號碼是自願的。如在工作前需要核實你的身份，我們日後才可能向你索取。如你提供，號碼會加密儲存，並只以遮蔽形式顯示，只有獲授權的職員才能查看。我們不會影印你的身份證。',
  'Who can see your data': '誰可以查看你的資料',
  'Authorised RabbitOTG staff, and technology providers who host the data, send emails or handle card payments for us under confidentiality. We do not sell your personal data. We will not show your HKID number to customers.':
    '獲授權的 RabbitOTG 職員，以及在保密條件下為我們託管資料、發送電郵或處理信用卡付款的技術服務供應商。我們不會出售你的個人資料，也不會向客戶顯示你的身份證號碼。',
  'If you do not give it': '如果你不提供',
  'Giving us the fields marked as required is voluntary, but we cannot register you without them.':
    '提供標示為必填的欄位屬自願性質，但沒有這些資料，我們無法為你登記。',
  'How long we keep it': '保存多久',
  'We keep your data only as long as we need it for these purposes. You can ask us to delete your registration at any time.':
    '我們只會在為上述目的所需的期間內保存你的資料。你可以隨時要求我們刪除你的登記。',
  'Your rights': '你的權利',
  'You can ask to see, correct or delete the personal data we hold about you.':
    '你可以要求查閱、更正或刪除我們持有的你的個人資料。',
  'We will publish our contact details before we open.': '我們會在開張前公佈聯絡方式。',
  'Updates and marketing': '消息及推廣',
  'We only send you updates if you tick the optional box. You can withdraw at any time.':
    '只有在你剔選選填項目時，我們才會向你發送消息。你可以隨時撤回。'
};

let LANG = 'en'; // 'en' English, 'zh' Traditional Chinese (Hong Kong), 'cn' Simplified Chinese (Mandarin)
(function detect() {
  try {
    const s = localStorage.getItem('rabbitotg-lang');
    if (s === 'en' || s === 'zh' || s === 'cn') {
      LANG = s;
      return;
    }
  } catch (e) {}
  const l = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']).map(
    x => String(x).toLowerCase()
  );
  const f = l.find(x => /^zh/.test(x));
  if (f) LANG = /^zh-(hk|tw|mo|hant)/.test(f) ? 'zh' : 'cn';
})();

const norm = s => s.replace(/\s+/g, ' ').trim();
const dict = () => (LANG === 'cn' ? (typeof ZH_CN !== 'undefined' ? ZH_CN : {}) : ZH);
const tr = en => {
  if (LANG === 'en') return en;
  const z = dict()[en];
  if (z === undefined) {
    if (/[A-Za-z]{3}/.test(en)) (window.__missing || (window.__missing = new Set())).add(en);
    return en;
  }
  return z;
};
const tl = v =>
  String(v)
    .split(', ')
    .map(tr)
    .join(LANG === 'en' ? ', ' : '、'); // comma lists of known labels
function T(en, vars) {
  let s = tr(en);
  if (vars)
    s = s.replace(/\{(\w+)\}/g, (m, k) =>
      k in vars ? (k === 'cat' || k === 'svc' || k === 'phys' ? tl(vars[k]) : vars[k]) : m
    );
  return s;
}
const HOOKS = [];
const onLang = f => HOOKS.push(f);
const TXT = new WeakMap(),
  ATT = new WeakMap(),
  HTM = new WeakMap(),
  ATTRS = ['placeholder', 'aria-label', 'alt', 'title'];

/* Translate everything that was written into the HTML. Originals are remembered, so switching back is exact. */
function applyStatic() {
  const skip = 'script,style,svg,[data-skip],[data-t],[data-i18nh]';
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT),
    nodes = [];
  let n;
  while ((n = w.nextNode())) nodes.push(n);
  nodes.forEach(n => {
    const p = n.parentElement;
    if (!p || p.closest(skip)) return;
    if (!TXT.has(n)) {
      if (!norm(n.nodeValue)) return;
      TXT.set(n, n.nodeValue);
    }
    const o = TXT.get(n),
      k = norm(o),
      z = tr(k);
    n.nodeValue = z === k ? o : o.match(/^\s*/)[0] + z + o.match(/\s*$/)[0];
  });
  document.querySelectorAll(ATTRS.map(a => '[' + a + ']').join(',')).forEach(el => {
    if (el.closest('[data-skip]')) return;
    let m = ATT.get(el);
    if (!m) {
      m = {};
      ATT.set(el, m);
    }
    ATTRS.forEach(a => {
      if (!el.hasAttribute(a)) return;
      if (!(a in m)) m[a] = el.getAttribute(a);
      el.setAttribute(a, tr(m[a]));
    });
  });
  document.querySelectorAll('[data-i18nh]').forEach(el => {
    if (!HTM.has(el)) HTM.set(el, el.innerHTML);
    const o = HTM.get(el),
      z = LANG === 'en' ? undefined : dict()[norm(o)];
    el.innerHTML = z !== undefined ? z : o;
  });
  const md = document.querySelector('meta[name="description"]');
  if (md) {
    if (!md.dataset.en) md.dataset.en = md.content;
    md.content = tr(md.dataset.en);
  }
}
/* Text made by JavaScript: elements carry data-t (English key) and optional data-tv (variables). */
function retrans() {
  document.querySelectorAll('[data-t]').forEach(el => {
    const v = el.dataset.tv ? JSON.parse(el.dataset.tv) : undefined;
    el.textContent = T(el.dataset.t, v);
  });
}
function paintSwitch() {
  document.documentElement.lang = { en: 'en', zh: 'zh-Hant-HK', cn: 'zh-Hans-CN' }[LANG];
  document
    .querySelectorAll('[data-lang]')
    .forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === LANG)));
}
function setLang(l) {
  LANG = l === 'zh' || l === 'cn' ? l : 'en';
  try {
    localStorage.setItem('rabbitotg-lang', LANG);
  } catch (e) {}
  paintSwitch();
  HOOKS.forEach(f => f()); // re-render generated parts first, then the static text
  applyStatic();
  retrans();
}
document.querySelectorAll('[data-lang]').forEach(
  b =>
    (b.onclick = () => {
      if (b.dataset.lang !== LANG) setLang(b.dataset.lang);
    })
);
