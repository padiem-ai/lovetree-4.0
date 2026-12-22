// 러브트리 5.1(#3063): 모양 · 놀이판은 /v5/ 공용을 쓰고, 대문(M1)과 트리 화면 보기 연결(M4a)만 /v51/ 로 갈라 붙인다.
// 순서가 중요하다: /v5/limone/arcade.js 가 /v5/limone/shapes.js 를 먼저 불러 보기를 등록하고, 그 뒤에 /v51/ 보기 연결이 같은 보기를 다시 등록해 덮는다.
import '/v5/limone/shapes.js';
import '/v5/limone/arcade.js';
import './shapes.js';
import './door.js';
LT.begin();
