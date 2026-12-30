// #3194: 러브트리 5.1 추천 트리 55 — 옛 11(s0…s10, /v5/limone/data.js 가 채운 자리 그대로) + 새 35(s11…s45) + 한 그루 칸의 예시 9(s46…s54).
// 대문에 서는 차례는 picks51.js 가 따로 정한다. 여기의 번호는 나눈 주소(/tree?g=s번호)와 댓글이 가리키므로 바꾸지 않는다.
// 디자인 v7.9(3ae52a9b) picks2.js 에서 뽑았다 — 손으로 고치지 말고 tools/make-data51.mjs 를 다시 돌린다.
// 이 파일 = 목록 자료: 이름 · 주인 · 캐릭터 · 순간 수 · 처음 세 순간(미리보기). 첫 화면은 이 자료만 받는다.
// boards51.js = 트리 열 때 자료: 순간 전체 · 영상 제목 — 트리를 열 때(Data51.full) 또는 넘겨 보는 화면이 전부를 필요로 할 때(Data51.all) 불러 온다.
// 새 35 의 나중 순간은 미리보기 자리에 처음 세 순간이 들어 있고, 트리를 열 때 전체로 채워진다(같은 자리 배열을 그대로 둔다).
import '/v5/limone/data.js';
const L51 = [...LEMONS, 'rewind'];      // 일곱 번째 친구 토리(rewind) — 디자인 buddies 일곱 번째와 같은 자리
// 미리보기 순간의 영상 제목(첫 화면이 쓰는 것만).
const PT51 = {
 "lIDfAxkwzGI": "Heavy Serenade",
 "nH7DSu08orQ": "긴 소원",
 "7thH4kfblMQ": "TIC TIC",
 "seSOmL0XBZQ": "Bite Me",
 "wrNVk-UEE94": "I Want You",
 "7nT4-kGpLBk": "No Doubt",
 "gdZLi9oWNZg": "BTS (방탄소년단) 'Dynamite' Official MV",
 "U0G5OA6ZH5w": "ATEEZ(에이티즈) - 'BOUNCY (K-HOT CHILLI PEPPERS)' Official MV",
 "ByX8EZq8500": "RESCENE (리센느) 'Heart Drop' Official MV",
 "w5XxXWJrARU": "[입덕직캠] 방탄소년단 정국 직캠 4K ‘작은 것들을 위한 시 (Boy With Luv)’ (BTS JUNGKOOK FanCam) | @MCOU",
 "ZbWufTiEUx8": "[BANGTAN BOMB] ‘Butter’ Stage CAM (Jung Kook focus) @ SiriusXM - BTS (방탄소년단)",
 "hEzuW0jH6gs": "방탄소년단 전정국 웃긴 영상 모음 ( BTS JK FUNNY MOMENTS )",
 "6af1dAc9rXo": "Roman Holiday (2/10) Movie CLIP - The Mouth of Truth (1953) HD",
 "5kiNJcDG4E0": "The Beginning of a Beautiful Friendship - Casablanca (6/6) Movie CLIP (1942) HD",
 "pyMU8O2B2Vs": "Singin' in the Rain | Good Mornin' | Warner Bros. Entertainment",
 "VINDNiicjb4": "[입덕직캠] 리센느 원이 직캠 4K 'LOVE ATTACK' (RESCENE WONI FanCam) | @MCOUNTDOWN_2026.6.18",
 "TdXEi3nsuao": "[얼빡직캠 4K] 리센느 원이 'With' (RESCENE WONI Facecam) @뮤직뱅크(Music Bank) 261106",
 "AT_coOD7phk": "[릴레이댄스] 리센느(RESCENE) - Pretty Girl (4K)",
 "YXYdH60kmws": "선재 업고 튀어 · 우산 엔딩 (tvN DRAMA)",
 "p5VkQ_ZDWu4": "[#사랑의불시착] 표치수 연기력 폭발🔥  5중대 모두를 절망에 빠뜨린 총 맞은 세리",
 "fY5_jaar5Ys": "[#눈물의여왕 11화] 기자회견에서 시한부 발표한 홍해인 ㅠㅠ 쓰러진 홍해인에 지금껏 잘해 주지 못한 죄책감으로 오열하는 가족들... 💦 | #",
 "qljoDIbsImY": "[K-Fancam] 에이티즈 산 직캠 'Ice On My Teeth' (ATEEZ SAN Fancam) @뮤직뱅크(Music Bank) 2411",
 "AZQUhZuLx-k": "[MPD직캠] 에이티즈 산 직캠 'HALA HALA' (ATEEZ SAN FanCam) | @MCOUNTDOWN_2019.1.31",
 "L5B9SbqAs08": "[ATEEZ] 4K かわいいだけじゃだめですか？ 260719 에이티즈 팬미팅",
 "DfG6VKnjrVw": "Adele - Hello (Live at the NRJ Awards)",
 "3iM_06QeZi8": "[IU] '내 손을 잡아(Hold My Hand)' Live Clip (2019 IU Tour Concert 'Love, poem')",
 "vbvyNnw8Qjg": "Queen - Bohemian Rhapsody (Live Aid 1985)",
 "AX0CIHA2f1M": "[입덕직캠] 방탄소년단 뷔 직캠 4K ‘작은 것들을 위한 시 (Boy With Luv)’ (BTS V FanCam) | @MCOUNTDOWN_2",
 "7NVQNqI8OI4": "[SPECIAL CLIP] BTS (방탄소년단) 'So What' (V focus) @ 'LOVE YOURSELF : SPEAK YOURSELF",
 "KyG-kG5nB3Q": "[방탄소년단] 모태귀여움 장착한 강아지 뷔♡",
 "HvQBo5fYdvk": "손흥민 국가대표 골모음(59골)(2011-2026)",
 "MCWJNOfJoSM": "Argentina v France: Full Penalty Shoot-out | 2022 #FIFAWorldCup Final",
 "GZsYumGmavk": "밴쿠버에서 '피겨 퀸' 등극! 김연아의 금빛 스케이팅 다시보기 | 2010 밴쿠버 동계올림픽｜지금 올림픽",
 "pTJxT5d5rgI": "[얼빡직캠 4K] 리센느 리브 'With' (RESCENE LIV Facecam) @뮤직뱅크(Music Bank) 261106",
 "a6uFyfzz6r4": "[#음중직캠] RESCENE LIV (리센느 리브) – Pretty Girl FanCam | 쇼! 음악중심 | MBC260711",
 "iGgAH6O4JIs": "(ENG SUB) 바로 이 영상! 모두가 찾는 리센느 리브 '발가락 따봉' 최초 발생지 🦶👍 | 기묘한 뷰티샵",
 "70NhEBzLKU8": "Spirited Away | Multi-Audio Clip: Don't Breathe, Chihiro! | Netflix",
 "yao9ww00ul4": "Visuals - Your Name (4K)",
 "F2bk_9T482g": "Favorite Pixar's Up scene ever - Ellie and Carl's relationship through time, Sad",
 "Nu1OUc47RH0": "Cutest cat moments on the internet 🐱😺",
 "wpQKNdl9iVQ": "THE FIRST SNOW - Topi the Corgi",
 "I-ovzUNno7g": "Panda cubs and nanny Mei’s war Ⅱ",
 "GfX62fI1NyA": "[MPD직캠] 방탄소년단 지민 직캠 4K 'FAKE LOVE' (BTS JI MIN FanCam) | @MCOUNTDOWN_2018.5.31",
 "EnHAN_VlJnc": "[4K] 2026 0516 BTS WORLD TOUR ‘ARIRANG’ in STANFORD - Body to Body JIMIN FOCUS F",
 "9obLjPgL8Qs": "[방탄소년단/BTS]석진이가 꼽은 멤버들의 귀여운 점(PART.1)",
 "MilKNyALZ6w": "[입덕직캠] 방탄소년단 진 직캠 4K ‘작은 것들을 위한 시 (Boy With Luv)’ (BTS JIN FanCam) | @MCOUNTDOWN",
 "ILHozj9ncG0": "[MPD직캠] 방탄소년단 진 직캠 4K 'FAKE LOVE' (BTS JIN FanCam) | @MCOUNTDOWN_2018.5.31",
 "EyjvA_3xcjY": "[방탄소년단/BTS]석진이가 꼽은 멤버들의 귀여운 점(PART.2)",
 "XVGi-iDfFNY": "[입덕직캠] 방탄소년단 RM 직캠 4K ‘작은 것들을 위한 시 (Boy With Luv)’ (BTS RM FanCam) | @MCOUNTDOWN",
 "sPKJyM4_VOE": "[MPD직캠] 방탄소년단 RM 직캠 4K 'FAKE LOVE' (BTS RM FanCam) | @MCOUNTDOWN_2018.5.31",
 "wmvvFDGh-rI": "[방탄소년단/RM] 내가 보려고 만든 김남준 달방 귀여움 모음♥",
 "9Yroyad2Vto": "[입덕직캠] 제이홉 직캠 4K 'Killin' It Girl (Solo Version)' (j-hope FanCam) | @MCOUNTDOWN_",
 "VEAl4KjrQDA": "[입덕직캠] 방탄소년단 제이홉 직캠 4K ‘작은 것들을 위한 시 (Boy With Luv)’ (BTS J-HOPE FanCam) | @MCOUN",
 "-nCkTwOHA8E": "[방탄소년단/제이홉] 내가 보려고 만든 정호석 달방 귀여움 모음♥",
 "GCJ1_mlL6WI": "[입덕직캠] 방탄소년단 슈가 직캠 4K ‘작은 것들을 위한 시 (Boy With Luv)’ (BTS SUGA FanCam) | @MCOUNTDO",
 "26kdQJhtfA8": "[BANGTAN BOMB] ‘Butter’ Stage CAM (SUGA focus) @ SiriusXM - BTS (방탄소년단)",
 "hCyuy-CDTuc": "슈가 천재짱짱맨뿡뿡 빠지면 답안나오는 민빠답 민윤기 민슈가 웃긴 영상 모음 BTS SUGA FUNNY",
 "QArw7gLGvIA": "[얼빡직캠 4K] 리센느 미나미 'With' (RESCENE MINAMI Facecam) @뮤직뱅크(Music Bank) 261106",
 "hxijMy2tXGE": "[입덕직캠] 리센느 미나미 직캠 4K 'LOVE ATTACK' (RESCENE MINAMI FanCam) | @MCOUNTDOWN_2026.6.",
 "Nw4BTs2K3X4": "(ENG SUB)갸루 미나미 \"러쉬 야호~💖\" 당한 만큼 돌려주는 여돌의 러쉬 알바 체험기 ㅋㅋㅋ | 깜짝카메라 | 리센느(RESCENE) | ",
 "Af4OJgJ55z8": "[입덕직캠] 리센느 제나 직캠 4K 'LOVE ATTACK' (RESCENE ZENA FanCam) | @MCOUNTDOWN_2026.6.18",
 "W9H1baYHAmQ": "[입덕직캠] 리센느 제나 직캠 4K 'Pretty Girl' (RESCENE ZENA FanCam) | @MCOUNTDOWN_2026.7.9",
 "fHi9yZNLJVQ": "현직 걸그룹에게 배우는 직캠 필살기 [리센느 초대석]",
 "NeTurAW6mQo": "[입덕직캠] 에이티즈 홍중 직캠 4K 'THANXX' (ATEEZ Hong Joong FanCam) | @ATEEZ COMEBACK CONCER",
 "NadiBAGhkiA": "[얼빡직캠 4K] 에이티즈 홍중 'BAD' (ATEEZ HONGJOONG Facecam) @뮤직뱅크(Music Bank) 260703",
 "dCLsFfxcH74": "[에이티즈/ATEEZ] 리더 홍중이의 육아일기..",
 "3MIkK4ujCTo": "[#최애직캠] ATEEZ SEONGHWA (에이티즈 성화) – BAD | 쇼! 음악중심 | MBC260704",
 "wRQ06KoOgtw": "[#음중직캠] ATEEZ SEONGHWA (에이티즈 성화) – Drip FanCam | 쇼! 음악중심 | MBC261031",
 "E7MrEvROh-w": "뒤에 고양이는 키우시는 거에요?",
 "WGQLbEqSXI0": "[얼빡직캠 4K] 에이티즈 윤호 'Ice On My Teeth' (ATEEZ YUNHO Facecam) @뮤직뱅크(Music Bank) 2411",
 "3wFBSvEXCxQ": "[얼빡직캠 4K] 에이티즈 윤호 'Adrenaline' (ATEEZ YUNHO Facecam) @뮤직뱅크(Music Bank) 260206",
 "px70TyTINkc": "[에이티즈 우영/윤호] 고양이가 강아지를 너무 좋아하면 생기는 일",
 "0KTX9pnVZv4": "[얼빡직캠 4K] 에이티즈 민기 'BAD' (ATEEZ MINGI Facecam) @뮤직뱅크(Music Bank) 260703",
 "nwIFH_zfkok": "[K-Fancam] 에이티즈 민기 직캠 'Ice On My Teeth' (ATEEZ MINGI Fancam) @뮤직뱅크(Music Bank) 2",
 "SpYQduIMJPY": "mingi moments that cured my depression",
 "kZ7iFZapn14": "[#최애직캠] ATEEZ WOOYOUNG (에이티즈 우영) – BAD | 쇼! 음악중심 | MBC260704",
 "vn1neuW0D_w": "[MPD직캠] 에이티즈 우영 직캠 ‘Say My Name’ (ATEEZ WOOYOUNG FanCam) | @MCOUNTDOWN_2019.1.17",
 "vYnFYbARYAU": "[에이티즈/ATEEZ]밉지 않은 장꾸력만렙 정우영 모음 zip.",
 "5-u3ulzIeKE": "[입덕직캠] 에이티즈 최종호 직캠 4K ‘Answer’ (ATEEZ Choi Jong Ho FanCam) | @MCOUNTDOWN_2020.1.",
 "4hm9BH-oUqg": "[예능연구소] ATEEZ JONGHO - BOUNCY(에이티즈 종호 - 바운시) FanCam | Show! MusicCore | MBC23061",
 "ikoQEOKsm7Q": "[ATEEZ] choi jongho is babie",
 "tt7666113192027884820": "'NORMAL (Korean Ver.)’ Stage CAM (",
 "tt7718297771773529364": "🐶📲🐰",
 "tt7718401163321789704": "秘密の Girls talk",
 "tt7666112803752824084": "'NORMAL (Korean Ver.)’ Stage CAM (",
 "tt7719794038127283508": "아 진짜 (•˕ •マ.ᐣ",
 "tt7718284020001377588": "𝑓𝑒𝑒𝑙 𝑙𝑖𝑘𝑒 🖤",
 "tt7717674300462877953": "Come back and back",
 "tt7716930401037471028": "Today is",
 "tt7716021285796498740": "huss huss huss",
 "tt7719863537828973845": "그런 남자 여기 있잖아",
 "WQItQYw1Reg": "[5화 미방분] “보는 눈이 없네!!!” 송건희 장점 나열하는 김혜윤 앞에서 평정심🔥 잃은 변우석ㅋㅋㅋㅋ #선재업고튀어 EP.5",
 "gXqFUA0ih1k": "BTS Jimin Being The Funniest Comedian",
 "fIOpZO4HWOU": "방탄소년단 정호석 제이홉 웃긴 영상 모음 ( BTS JHOPE FUNNY MOMENTS )",
 "o6X0VES40yU": "ATEEZ HONGJOONG LAUGHING/CUTE MOMENTS",
 "demUFcfDp8o": "Don’t touch that #Shorts",
 "rOPLfaeLyrU": "NINA 님과 해, 쩌는 짓 😎 #Shorts",
 "2tsTgnWstaU": "사랑하는 우리 둘이 언제나 이대로🍒 #Shorts",
 "k5ksIjQ3_AM": "나를 부르는 echo🔊 ꒰ 𝐖𝐢𝐭𝐡 ꒱ #리즈 선배님@IVEstarship",
 "Zoo6GgP7lOU": "오랜만에 돌아온 비지보이 👩‍💻",
 "whb-pGl6IB4": "나를 부르는 echo🔊 ꒰ 𝐖𝐢𝐭𝐡 ꒱ #KIMCHAEWON 선배님@LESSERAFIM_official",
 "HJRim5C0L60": "[SUB] 리센느한테 풀 향기 나요~ 교관님은 그냥 발냄새😷 | 돌들의침묵 | 리센느(RESCENE) 'Deja Vu'",
 "r_w9Fb1WUhw": "Rescene being chaotic and funny 😂 MUST WATCH",
 "LkGfzIYbtXw": "Ateez: Seonghwa as relatable Mom",
 "kHue-HaXXzg": "Demi Lovato - Let It Go (from \"Frozen\") (Official Video)",
 "3d91_RcGGuM": "에이티즈가 쏘아 올린 퇴근 배틀 | ATEEZ(에이티즈)",
 "eazNXtXuohc": "SPIDER-MAN INTO THE SPIDER VERSE ''Leap Of Faith'' Movie Clip (4K ULTRA HD) 2018",
 "6mVRSw978io": "[ENG] 둘이서 이미지 세탁하려다 그룹 이미지 다망치고 가는(?) 에이티즈(ATEEZ) 홍중&민기ㅣEP.15",
 "tWRJB6EIQSU": "mingi and his struggles with hyungs",
 "47Q2v_pdbqM": "Wooyoung and his full-time job of being sassy",
 "DymJvK1Dj0s": "Best of Funny Animals 2025 😹🐾"
};
// [보드, 이름, 누구, 레몬 친구, 순간 수, 서로 다른 영상 수, 미리보기 세 순간(=[영상 번호, 시작, 끝, 쿵, 한마디, 모양, 세로?])]
const N51 = [
 ["p2_intro","입덕까지 딱 10초","BTS · ATEEZ · RESCENE",0,3,3,[["gdZLi9oWNZg",152.6,162.6,154.6,"여기서 심장 멈춤","하트"],["U0G5OA6ZH5w",73.6,83.6,75.6,"무대 장악 이거지","멋짐"],["ByX8EZq8500",41.2,51.2,43.2,"아기 같아","귀여움"]]],
 ["p2_bts0","정국, 이 눈빛 반칙","방탄소년단 정국",0,6,6,[["w5XxXWJrARU",193.2,201.2,195.2,"무대 장악 이거지","멋짐"],["ZbWufTiEUx8",66.4,74.4,68.4,"손끝까지 완벽","멋짐"],["hEzuW0jH6gs",298.3,306.3,300.3,"볼 콕 하고 싶다","귀여움"]]],
 ["p2_movie","다시 봐도 명장면 · 고전 영화","고전 영화",2,6,6,[["6af1dAc9rXo",64.7,72.7,66.7,"눈 마주친 줄","하트"],["5kiNJcDG4E0",125.1,133.1,127.1,"명장면은 명장면","물방울"],["pyMU8O2B2Vs",6.2,14.2,8.2,"타이밍 미쳤다 ㅋㅋ","별"]]],
 ["p2_rsc0","원이, 웃는 순간 끝났다","리센느 원이",1,5,5,[["VINDNiicjb4",149.8,157.8,151.8,"손끝까지 완벽","멋짐"],["TdXEi3nsuao",96,104,98,"이 각도 저장","멋짐"],["AT_coOD7phk",214.3,222.3,216.3,"이 리액션 귀여워","귀여움"]]],
 ["p2_drama","밤새 본 드라마 명장면","드라마",2,6,6,[["YXYdH60kmws",66,76,68,"다시 우산이 되어준 날","물방울"],["p5VkQ_ZDWu4",926.7,934.7,928.7,"여기부터 입덕","하트"],["fY5_jaar5Ys",314.9,322.9,316.9,"오래 남는 장면","물방울"]]],
 ["p2_atz4","산, 무대 위 다른 사람","에이티즈 산",6,6,6,[["qljoDIbsImY",143.6,151.6,145.6,"여기 소름","멋짐"],["AZQUhZuLx-k",183.4,191.4,185.4,"분위기 미쳤다","멋짐"],["L5B9SbqAs08",228.7,236.7,230.7,"이건 귀여움 반칙","귀여움"]]],
 ["p2_live","라이브 소름 구간","라이브",5,6,6,[["DfG6VKnjrVw",219.8,227.8,221.8,"여기 소름","멋짐"],["3iM_06QeZi8",143.6,151.6,145.6,"분위기 미쳤다","멋짐"],["vbvyNnw8Qjg",34.3,42.3,36.3,"이 눈빛 반칙","멋짐"]]],
 ["p2_bts2","뷔, 얼굴이 장르","방탄소년단 뷔",2,6,6,[["AX0CIHA2f1M",5.1,13.1,7.1,"이 각도 저장","멋짐"],["7NVQNqI8OI4",216.7,224.7,218.7,"여기 소름","멋짐"],["KyG-kG5nB3Q",50.5,58.5,52.5,"말투 너무 귀여워","귀여움"]]],
 ["p2_sport","소리 지른 스포츠 순간","스포츠",6,6,6,[["HvQBo5fYdvk",68.2,76.2,70.2,"분위기 미쳤다","멋짐"],["MCWJNOfJoSM",351.4,359.4,353.4,"이 눈빛 반칙","멋짐"],["GZsYumGmavk",384,392,386,"다시 봐도 뭉클","물방울"]]],
 ["p2_rsc1","리브, 눈을 못 떼","리센느 리브",2,5,5,[["pTJxT5d5rgI",87.3,95.3,89.3,"이 각도 저장","멋짐"],["a6uFyfzz6r4",139.4,147.4,141.4,"여기 소름","멋짐"],["iGgAH6O4JIs",730.8,738.8,732.8,"말투 너무 귀여워","귀여움"]]],
 ["p2_toon","애니 명장면 모음","애니메이션",4,5,5,[["70NhEBzLKU8",67,75,69,"다시 봐도 뭉클","물방울"],["yao9ww00ul4",155.4,163.4,157.4,"눈 마주친 줄","하트"],["F2bk_9T482g",102.4,110.4,104.4,"명장면은 명장면","물방울"]]],
 ["p2_atz3","여상, 어제까지 이름도 몰랐는데","에이티즈 여상",5,5,5,[["puaWQmU58II",112,120,115,"이 각도 저장","멋짐"],["3redD2wbK3Y",132,140,135,"여기 소름","멋짐"],["nnpUJIW8r80",14,25,16,"말 한마디에 넘어감","하트",1]]],
 ["p2_animal","귀여워서 저장한 동물 순간","동물",1,6,6,[["Nu1OUc47RH0",12,20,14,"이건 귀여움 반칙","귀여움"],["wpQKNdl9iVQ",219.1,227.1,221.1,"웃는 거 봐 ㅠㅠ","귀여움"],["I-ovzUNno7g",154.6,162.6,156.6,"몇 번을 봐도 웃김","별"]]],
 ["p2_bts1","지민이 무대만 보면","방탄소년단 지민",1,6,6,[["GfX62fI1NyA",97.2,105.2,99.2,"손끝까지 완벽","멋짐"],["EnHAN_VlJnc",162.7,170.7,164.7,"이 각도 저장","멋짐"],["9obLjPgL8Qs",33.2,41.2,35.2,"이 리액션 귀여워","귀여움"]]],
 ["p2_bts3","진이 웃으면 나도 웃음","방탄소년단 진",3,6,6,[["MilKNyALZ6w",188.2,196.2,190.2,"여기 소름","멋짐"],["ILHozj9ncG0",27.8,35.8,29.8,"분위기 미쳤다","멋짐"],["EyjvA_3xcjY",53.6,61.6,55.6,"이건 귀여움 반칙","귀여움"]]],
 ["p2_bts4","RM, 말하는 것도 멋있어","방탄소년단 RM",4,6,6,[["XVGi-iDfFNY",132,140,134,"분위기 미쳤다","멋짐"],["sPKJyM4_VOE",40.2,48.2,42.2,"이 눈빛 반칙","멋짐"],["wmvvFDGh-rI",294.8,302.8,296.8,"웃는 거 봐 ㅠㅠ","귀여움"]]],
 ["p2_bts5","제이홉 에너지 충전","방탄소년단 제이홉",5,6,6,[["9Yroyad2Vto",119.4,127.4,121.4,"이 눈빛 반칙","멋짐"],["VEAl4KjrQDA",40.7,48.7,42.7,"무대 장악 이거지","멋짐"],["-nCkTwOHA8E",302,310,304,"아기 같아","귀여움"]]],
 ["p2_bts6","슈가, 무심한 듯 다정","방탄소년단 슈가",6,6,6,[["GCJ1_mlL6WI",39.6,47.6,41.6,"무대 장악 이거지","멋짐"],["26kdQJhtfA8",66.4,74.4,68.4,"손끝까지 완벽","멋짐"],["hCyuy-CDTuc",276.5,284.5,278.5,"볼 콕 하고 싶다","귀여움"]]],
 ["p2_rsc2","미나미, 볼수록 빠져","리센느 미나미",3,6,6,[["QArw7gLGvIA",187.4,195.4,189.4,"여기 소름","멋짐"],["hxijMy2tXGE",141.9,149.9,143.9,"분위기 미쳤다","멋짐"],["Nw4BTs2K3X4",295.9,303.9,297.9,"이건 귀여움 반칙","귀여움"]]],
 ["p2_rsc4","제나, 막내의 반전","리센느 제나",5,5,5,[["Af4OJgJ55z8",44.9,52.9,46.9,"분위기 미쳤다","멋짐"],["W9H1baYHAmQ",209.1,217.1,211.1,"이 눈빛 반칙","멋짐"],["fHi9yZNLJVQ",196.5,204.5,198.5,"웃는 거 봐 ㅠㅠ","귀여움"]]],
 ["p2_atz0","홍중, 캡틴의 무대","에이티즈 홍중",2,6,6,[["NeTurAW6mQo",3.9,11.9,5.9,"이 눈빛 반칙","멋짐"],["NadiBAGhkiA",69.4,77.4,71.4,"무대 장악 이거지","멋짐"],["dCLsFfxcH74",86.3,94.3,88.3,"아기 같아","귀여움"]]],
 ["p2_atz1","성화, 우아함 그 자체","에이티즈 성화",3,6,6,[["3MIkK4ujCTo",118.8,126.8,120.8,"무대 장악 이거지","멋짐"],["wRQ06KoOgtw",84,92,86,"손끝까지 완벽","멋짐"],["E7MrEvROh-w",326,334,328,"볼 콕 하고 싶다","귀여움"]]],
 ["p2_atz2","윤호, 웃음이 커","에이티즈 윤호",4,6,6,[["WGQLbEqSXI0",13.8,21.8,15.8,"손끝까지 완벽","멋짐"],["3wFBSvEXCxQ",74.5,82.5,76.5,"이 각도 저장","멋짐"],["px70TyTINkc",263.7,271.7,265.7,"이 리액션 귀여워","귀여움"]]],
 ["p2_atz5","민기, 목소리부터 반칙","에이티즈 민기",0,5,5,[["0KTX9pnVZv4",147.5,155.5,149.5,"분위기 미쳤다","멋짐"],["nwIFH_zfkok",115.6,123.6,117.6,"이 눈빛 반칙","멋짐"],["SpYQduIMJPY",210.9,218.9,212.9,"웃는 거 봐 ㅠㅠ","귀여움"]]],
 ["p2_atz6","우영, 장난꾸러기","에이티즈 우영",1,5,5,[["kZ7iFZapn14",169,177,171,"이 눈빛 반칙","멋짐"],["vn1neuW0D_w",200.5,208.5,202.5,"무대 장악 이거지","멋짐"],["vYnFYbARYAU",366,374,368,"아기 같아","귀여움"]]],
 ["p2_atz7","종호, 고음 들으러 옴","에이티즈 종호",2,5,5,[["5-u3ulzIeKE",182.8,190.8,184.8,"무대 장악 이거지","멋짐"],["4hm9BH-oUqg",81.6,89.6,83.6,"손끝까지 완벽","멋짐"],["ikoQEOKsm7Q",314.7,322.7,316.7,"볼 콕 하고 싶다","귀여움"]]],
 ["tt_all","틱톡으로만 · 챌린지 한 바퀴","틱톡 · 아이돌",1,10,10,[["tt7666113192027884820",15.3,23.3,15.3,"이건 귀여움 반칙","귀여움",1],["tt7718297771773529364",0,6,0,"이건 귀여움 반칙","귀여움",1],["tt7718401163321789704",5.7,13.7,5.7,"이건 귀여움 반칙","귀여움",1]]],
 ["mx_bts","방탄 · 유튜브와 틱톡 섞어서","방탄소년단",3,6,6,[["w5XxXWJrARU",193.2,201.2,195.2,"무대 장악 이거지","멋짐"],["tt7666112803752824084",15.3,23.3,15.3,"여기서 빵 터짐 ㅋㅋ","별",1],["GfX62fI1NyA",97.2,105.2,99.2,"손끝까지 완벽","멋짐"]]],
 ["tt_girl","틱톡 · 걸그룹 챌린지","아이브 · 에스파 · 엔믹스 · 리센느",1,8,8,[["tt7719794038127283508",0,9,0,"이건 귀여움 반칙","귀여움",1],["tt7718284020001377588",4.2,12.2,4.2,"이 순간 때문에 계속 돌려 봄","하트",1],["tt7717674300462877953",5.7,13.7,5.7,"이건 귀여움 반칙","귀여움",1]]],
 ["tt_boy","틱톡 · 보이그룹 챌린지","엔하이픈 · 투어스 · 에이티즈 · 코르티스 · 라이즈",4,8,8,[["tt7716930401037471028",0,11,0,"이 눈빛 반칙","멋짐",1],["tt7716021285796498740",0,10,0,"이 리액션 뭐야 ㅋㅋ","별",1],["tt7719863537828973845",0,11,0,"이 눈빛 반칙","멋짐",1]]],
 ["sc_lime","열여섯 순간 나무","러브트리 추천",4,14,14,[["6af1dAc9rXo",64.7,72.7,66.7,"눈 마주친 줄","하트"],["w5XxXWJrARU",193.2,201.2,195.2,"무대 장악 이거지","멋짐"],["hEzuW0jH6gs",298.3,306.3,300.3,"볼 콕 하고 싶다","귀여움"]]],
 ["sc_sun","서른 순간 꽉 찬 나무","러브트리 추천",5,30,30,[["WQItQYw1Reg",64.4,72.4,66.4,"눈 마주친 줄","하트"],["gXqFUA0ih1k",235.2,243.2,237.2,"이 리액션 뭐야 ㅋㅋ","별"],["AX0CIHA2f1M",5.1,13.1,7.1,"이 각도 저장","멋짐"]]],
 ["sc_flw","서른 순간 꽃 핀 나무","러브트리 추천",6,30,30,[["-nCkTwOHA8E",302,310,304,"아기 같아","귀여움"],["GZsYumGmavk",384,392,386,"다시 봐도 뭉클","물방울"],["fIOpZO4HWOU",604.8,612.8,606.8,"타이밍 미쳤다 ㅋㅋ","별"]]],
 ["sc_blm","꽃이 다 핀 나무","러브트리 추천",0,16,16,[["fHi9yZNLJVQ",196.5,204.5,198.5,"웃는 거 봐 ㅠㅠ","귀여움"],["dCLsFfxcH74",86.3,94.3,88.3,"아기 같아","귀여움"],["o6X0VES40yU",33.2,41.2,35.2,"볼 콕 하고 싶다","귀여움"]]],
 ["sc_vin","밤새 자란 덩굴","러브트리 추천",1,16,16,[["hxijMy2tXGE",141.9,149.9,143.9,"분위기 미쳤다","멋짐"],["Af4OJgJ55z8",44.9,52.9,46.9,"분위기 미쳤다","멋짐"],["W9H1baYHAmQ",209.1,217.1,211.1,"이 눈빛 반칙","멋짐"]]],
 ["sc_shA","쇼츠로 도는 순간","러브트리 추천",0,9,9,[["demUFcfDp8o",10.3,13,12.3,"여기서 심장 멈춤","하트",1],["rOPLfaeLyrU",27.4,31,29.4,"무대 장악 이거지","멋짐",1],["2tsTgnWstaU",20.8,24,22.8,"아기 같아","귀여움",1]]],
 ["sc_shB","세워 둔 기억 조각","러브트리 추천",1,9,9,[["k5ksIjQ3_AM",5.2,13.2,7.2,"이 각도 저장","멋짐",1],["Zoo6GgP7lOU",17.8,21,19.8,"이 리액션 귀여워","귀여움",1],["whb-pGl6IB4",0,8,0.5,"여기서 못 참음 ㅋㅋ","별",1]]],
 ["sc_mnA","감정 가득 마인드맵","러브트리 추천",2,10,10,[["HJRim5C0L60",646.5,654.5,648.5,"몇 번을 봐도 웃김","별"],["vn1neuW0D_w",200.5,208.5,202.5,"무대 장악 이거지","멋짐"],["r_w9Fb1WUhw",31.6,39.6,33.6,"표정 봐 ㅋㅋ","별"]]],
 ["sc_mnB","감정별로 모은 순간","러브트리 추천",3,10,10,[["vbvyNnw8Qjg",34.3,42.3,36.3,"이 눈빛 반칙","멋짐"],["wpQKNdl9iVQ",219.1,227.1,221.1,"웃는 거 봐 ㅠㅠ","귀여움"],["LkGfzIYbtXw",310.3,318.3,312.3,"여기서 빵 터짐 ㅋㅋ","별"]]],
 ["sc_brd","실로 이은 보드","러브트리 추천",4,6,6,[["kHue-HaXXzg",143.5,151.5,145.5,"여기 소름","멋짐"],["3d91_RcGGuM",440.9,448.9,442.9,"여기서 빵 터짐 ㅋㅋ","별"],["eazNXtXuohc",46.6,54.6,48.6,"분위기 미쳤다","멋짐"]]],
 ["sc_cal","한 달의 순간","러브트리 추천",5,8,8,[["6mVRSw978io",818.5,826.5,820.5,"몇 번을 봐도 웃김","별",0,1796212800000],["tWRJB6EIQSU",79.8,87.8,81.8,"표정 봐 ㅋㅋ","별",0,1796472000000],["47Q2v_pdbqM",95.6,103.6,97.6,"타이밍 미쳤다 ㅋㅋ","별",0,1796644800000]]],
 ["sc_lp","돌려 듣는 엔하이픈","엔하이픈",6,8,8,[["seSOmL0XBZQ",58,68,60,"첫 소절부터 잠 다 깼다","멋짐"],["wrNVk-UEE94",58,68,60,"이건 밤에 들어야 해","하트"],["7nT4-kGpLBk",58,68,60,"후렴에서 못 빠져나왔다","귀여움"]]],
 ["sc_book","한 장씩 넘기는 엔믹스","엔믹스",0,6,6,[["lIDfAxkwzGI",58,68,60,"처음 넘긴 장","멋짐"],["nH7DSu08orQ",172,182,174,"이 표정 하나로 끝","하트"],["7thH4kfblMQ",58,68,60,"박자 타는 것 좀 봐","귀여움"]]],
 ["sc_wall","빙글빙글 영상 벽","러브트리 추천",1,24,24,[["I-ovzUNno7g",154.6,162.6,156.6,"몇 번을 봐도 웃김","별"],["DymJvK1Dj0s",473.2,481.2,475.2,"여기서 못 참음 ㅋㅋ","별"],["w5XxXWJrARU",193.2,201.2,195.2,"무대 장악 이거지","멋짐"]]]
];
const GL = (typeof Feel51 === 'object' && Feel51.glyphs) || glyphs;
// 틱톡 순간은 5.1 의 틱톡 재생기(tiktok.js)가 알아보는 칸을 함께 적는다.
const tik51 = (id) => { const v = /^tt(\d{19})$/.exec(id)?.[1]; if (!v) return {}; const url = 'https://www.tiktok.com/@x/video/' + v; return { kind: 'tiktok', platform: 'tiktok', videoId: v, url, openUrl: url, site: 'TikTok', poster: '' } };
// 자리의 영상이 다른 것으로 바뀐 두 트리: 전의 댓글과 마음이 새 영상에 붙지 않게 순간의 열쇠도 새로 준다
const SWAP51 = { sc_lp: 'sc_lpen', sc_book: 'sc_bknm' };
const mk51 = (id, r, i, ti) => ({ id: r[0], start: r[1], end: r[2], hit: r[3], note: r[4], shape: GL.includes(r[5]) ? r[5] : GL[0], vertical: !!r[6], memo: '', whole: false, out: false, momentKey: r[0] === 'YXYdH60kmws' ? 's-p2_sunj00' : 's-' + ((SWAP51[id] || id) + '0000000').slice(0, 7) + String(i).padStart(2, '0'), videoTitle: ti[r[0]] || '', ...(r[7] ? { at: r[7] } : {}), ...tik51(r[0]) });
const fillOne = (t, B) => { const rows = B.B51[t.boardId] || []; t.moments.length = 0; for (let j = 0; j < rows.length; j++) t.moments.push(mk51(t.boardId, rows[j], j, B.TT51)); t.full = true };
let bp = null;
const boards51 = () => (bp ??= import('./boards51.js'));
for (const t of SITE.trees) { t.n = t.moments.length; t.skinFree = true; }      // 모양은 고르지 않은 트리의 규칙(order.js), 디자인 11판의 skin 'auto' 와 같다. n 은 순간 수 — 대문 쌓기와 갤러리가 쓴다(지어낸 수 없음)
for (const [id, name, who, c, n, rich, rows] of N51) SITE.trees.push({ name, who, kind: 'basic', skin: 'mind', skinFree: true, characterId: L51[c], boardId: id, n, rich, moments: rows.map((r, i) => mk51(id, r, i, PT51)) });
const Data51 = {
  // 트리 하나: 그 트리의 순간 전체를 제 자리 배열에 채운다(번호는 그대로 — 댓글·마음이 가리키는 자리가 바뀌지 않는다).
  async full(key) { const t = SITE.trees[+String(key).replace(/^s/, '')]; if (!t || t.full || !t.boardId) return t; fillOne(t, await boards51()); return t },
  // 모든 트리: 넘겨 보는 화면·찾기가 추천 트리 순간 전부를 필요로 할 때 한 번만 불러 온다.
  async all() { const B = await boards51(); for (const t of SITE.trees) if (t.boardId && !t.full) fillOne(t, B); return SITE.trees },
  loaded: () => !!bp
};
globalThis.Data51 = Data51;
// 대문 그림에만 쓸 사본. 트리의 실제 순간·전체 읽음 표시는 건드리지 않는다.
export function pictured(tree, art) {
  const key = tree.boardId;
  if (!key || tree.full) return tree;
  const rest = art[key].map(([id, note, shape, vertical, at, start, end, hit], i) =>
    mk51(key, [id, start, end, hit, note, shape, vertical, at], i + 3, {}));
  return { ...tree, moments: tree.moments.concat(rest) };
}
