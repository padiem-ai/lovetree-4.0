import test from 'node:test';
import { opts } from './helpers/v51-dance.mjs';
import { phoneMenu } from './helpers/v51-dance-menu.mjs';

test('#3376 따라 하기 눕힘(844×390): 펼친 메뉴 여섯을 눌러 고르고, 새로고침 뒤에도 남으며, 단추가 화면 밖이나 다른 것 아래에 있지 않다', opts(180000), (t) => phoneMenu(t, 844, 390));
