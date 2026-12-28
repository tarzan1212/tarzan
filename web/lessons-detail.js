// 학습 화면의 "상세 학습" 본문. 과목별 파일(detail-1~3.js)을 하나로 합칩니다.
import { D1 } from './detail-1.js';
import { D2 } from './detail-2.js';
import { D3 } from './detail-3.js';
export const DETAIL = { ...D1, ...D2, ...D3 };
