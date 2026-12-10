-- #2441 번역 표 3개를 되돌리는 문장. 되돌리면 저장된 번역·언어 판별·하루 사용량이 함께 사라진다(원문은 다른 표에 있어 영향이 없다).
DROP TABLE IF EXISTS lovetree_translation_daily_usage;
DROP TABLE IF EXISTS lovetree_text_translations;
DROP TABLE IF EXISTS lovetree_text_language_detections;
