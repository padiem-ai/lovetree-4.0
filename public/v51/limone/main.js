// #3063 M4a: 5.1 트리 화면의 보기 연결만 /v51/ 것으로 바꿔 붙이고, 나머지는 /v5/ 것을 그대로 쓴다.
// 순서가 중요하다: /v5/limone/arcade.js 가 /v5/limone/shapes.js 를 먼저 불러 보기를 등록하고, 그 뒤에 /v51/ 것이 같은 보기를 다시 등록해 덮는다.
import '/v5/limone/arcade.js';
import './shapes.js';
import '/v5/limone/door.js';
LT.begin();
