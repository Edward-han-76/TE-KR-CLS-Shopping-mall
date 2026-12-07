export interface CpcSeriesGuideItem {
  series: string;
  subtitle: string;
  catalogPage: number;
  summary: string;
  contactType: string;
  electricalRating: string;
  positionsAndShells: string;
  sealingAndFeature: string;
}

export const CPC_GENERAL_OVERVIEW = {
  title: 'CPC (Circular Plastic Connectors) 일반 개요',
  catalogPage: 2,
  description:
    'TE Connectivity AMP CPC 원형 커넥터는 내충격성·경량·경제성을 겸비한 산업용 원형 커넥터 시스템입니다. UL 94V-0 난연 열가소성 하우징과 퀵 커넥트 나사식 커플링 링(Positive Detent), 오결합 방지 키잉(Polarized) 구조를 채택해 현장 배선 및 유지보수 시간을 획기적으로 줄여줍니다.',
  specs: [
    { label: '하우징 재질 / 인증', value: 'UL 94V-0 난연 열가소성 (RoHS · UL · CSA)' },
    { label: '작동 온도 / 내전압', value: '-40°C ~ +105°C (금속쉘 -55~+125°C) / 1,500V rms' },
    { label: '절연 저항 / 내구성', value: '5,000 MΩ 이상 / 금도금 500회 · 주석도금 25회 체결' },
    { label: '주요 적용 분야', value: '산업용 로봇·기계, 제어반, HVAC, EMS/BMS, 발전기, 농·건설장비' },
  ],
};

export const CPC_SERIES_GUIDES: Record<string, CpcSeriesGuideItem> = {
  'CPC Series 1': {
    series: 'CPC Series 1',
    subtitle: 'Size 16 Multimate 범용 신호 · 동축 공용 시리즈',
    catalogPage: 6,
    summary:
      '가장 널리 쓰이는 표준 CPC 시리즈로, 동일 Multimate 캐비티에 Type III+ 신호 단자와 초소형 동축(Coaxial) 단자를 호환 장착할 수 있습니다. 크림프·솔더·PCB 포스트 단자 및 One-Piece IP67 방수형까지 폭넓게 지원합니다.',
    contactType: 'Type III+ (Size 16) 핀/소켓 · 동축 단자 공용',
    electricalRating: '최대 13A / 600V AC/DC',
    positionsAndShells: '4 ~ 37핀 (Shell 11, 13, 17, 23)',
    sealingAndFeature: '일반 비방수 및 One-Piece IP67 방수형 지원',
  },
  'CPC Series 2': {
    series: 'CPC Series 2',
    subtitle: 'Size 20 고밀도 다극 신호 전용 시리즈',
    catalogPage: 6,
    summary:
      'Size 20 DF(정밀 프레스 성형) 및 Size 20 DM(절삭) 단자를 사용하는 고밀도 신호 커넥터입니다. 동일 쉘 크기 대비 가장 많은 핀수를 수용해 다채널 제어·계측 신호 배선에 적합합니다.',
    contactType: 'Size 20 DF / 20 DM 핀·소켓 (크림프·솔더·PCB)',
    electricalRating: '최대 7.5A / 250V AC/DC',
    positionsAndShells: '8 ~ 63핀 (Shell 11, 17, 23)',
    sealingAndFeature: '고밀도 신호 전송 · Standard & Reverse Mate',
  },
  'CPC Series 3': {
    series: 'CPC Series 3',
    subtitle: 'Type XII 고전류 파워 전용 시리즈',
    catalogPage: 6,
    summary:
      '단자당 최대 25A를 통전하는 Type XII(Size 8) 파워 단자 전용 시리즈입니다. 16~8 AWG 굵은 전원 케이블을 안정적으로 체결할 수 있어 장비 전원 입출력 배선에 표준으로 사용됩니다.',
    contactType: 'Type XII (Size 8) 고전류 파워 핀·소켓',
    electricalRating: '단자당 최대 25A / 600V AC/DC',
    positionsAndShells: '3핀 (Shell 17-3) · 7핀 (Shell 23-7)',
    sealingAndFeature: '산업용 전원 전용 · Standard & Reverse Mate',
  },
  'CPC Series 4': {
    series: 'CPC Series 4',
    subtitle: 'Size 16 신호 + Type XII 파워 하이브리드 시리즈',
    catalogPage: 6,
    summary:
      'Series 1의 신호/동축 기능과 Series 3의 고전류 파워 기능을 하나의 하우징에 결합한 혼합형 커넥터입니다. 전원선과 제어 신호선을 단일 커넥터로 통합해 배선 공간과 조립 공수를 줄입니다.',
    contactType: 'Type XII 파워(Size 8) + Type III+ 신호(Size 16) 혼합',
    electricalRating: '파워 최대 25A + 신호 최대 13A',
    positionsAndShells: '13 · 16 · 22핀 (Shell 23-16M 등)',
    sealingAndFeature: '전원·신호 일체형 복합 배선 구조',
  },
  'CPC Series 5': {
    series: 'CPC Series 5',
    subtitle: '.125 POWERBAND 고전류 방수 전원 시리즈 (Reverse Mate)',
    catalogPage: 47,
    summary:
      'MIL 규격 Size 8 절삭 단자급 통전 성능을 경제적인 정밀 성형 단자로 구현한 .125 POWERBAND 전용 고전류 방수 시리즈입니다. 프리행잉 및 패널 마운트 모두 IEC IP65/IP67 방수 성능을 제공합니다.',
    contactType: '.125 POWERBAND 단자 (10–8 AWG / 14–12 AWG)',
    electricalRating: '단자당 최대 50A / 250V AC/DC',
    positionsAndShells: '3핀 (Shell 17-3, Reverse Mate)',
    sealingAndFeature: 'IP65 · IP67 방수 (One-Piece / Two-Piece Sealed)',
  },
  'CPC Series 6': {
    series: 'CPC Series 6',
    subtitle: '.125 POWERBAND + Type III+ 방수 하이브리드 시리즈',
    catalogPage: 7,
    summary:
      'Series 5의 50A 고전류·방수 성능과 Series 1의 Type III+ 신호 전송 신뢰성을 단일 방수 하우징에 통합했습니다. 2극 고전류 전원과 8극/14극 제어 신호를 혹독한 습기·분진 환경에서 동시에 전송합니다.',
    contactType: '.125 POWERBAND 2극(전원) + Type III+ 8/14극(신호)',
    electricalRating: '전원 최대 50A + 신호 최대 13A / 250V',
    positionsAndShells: '10핀 (Shell 17-10) · 16핀 (Shell 23-16)',
    sealingAndFeature: 'IP65 · IP67 방수 (One-Piece / Two-Piece Sealed)',
  },
  'Metal-Shell CPC (Series 1)': {
    series: 'Metal-Shell CPC (Series 1)',
    subtitle: '니켈 도금 아연합금 금속쉘 신호 시리즈',
    catalogPage: 71,
    summary:
      'UL 94V-0 열가소성 인서트에 니켈 도금 아연합금(Zinc Alloy) 금속 쉘을 결합해 풀 메탈 MIL 커넥터급 내충격성과 강도를 합리적인 비용으로 제공합니다. 표준 Type III+ 단자를 그대로 사용합니다.',
    contactType: 'Type III+ (Size 16) Multimate 핀·소켓',
    electricalRating: '최대 13A / 작동 온도 -55°C ~ +125°C',
    positionsAndShells: '5·7·16·24·37핀 (Shell 14, 22, 28)',
    sealingAndFeature: '니켈 도금 아연합금 쉘 · 고내충격 / EMI 보호',
  },
  'Metal-Shell CPC (Series 3)': {
    series: 'Metal-Shell CPC (Series 3)',
    subtitle: '니켈 도금 아연합금 금속쉘 고전류 파워 시리즈',
    catalogPage: 71,
    summary:
      '금속 쉘의 뛰어난 기계적 강도와 Type XII 고전류 파워 단자를 결합한 중장비·고진동 환경용 파워 커넥터입니다. 사각 플랜지 리셉터클과 프리행잉 플러그 구성을 지원합니다.',
    contactType: 'Type XII (Size 8) 고전류 파워 핀·소켓',
    electricalRating: '최대 25A~35A / 작동 온도 -55°C ~ +125°C',
    positionsAndShells: '3핀 (Shell 22-3) · 7핀 (Shell 28-7)',
    sealingAndFeature: '니켈 도금 아연합금 쉘 · 고진동·고전류 산업용',
  },
  'Mini CPC': {
    series: 'Mini CPC',
    subtitle: '초소형 · 고밀도 IP67 방수 원형 커넥터',
    catalogPage: 66,
    summary:
      '기존 Mini-Universal MATE-N-LOK 크림프 단자(30–22 AWG)를 사용하는 초소형 IP67 방수 원형 커넥터입니다. 1/4 회전 퀵 커플링 링과 잼 너트 패널 고정을 지원해 공간 제약이 큰 계측·운송 장비에 최적화되어 있습니다.',
    contactType: 'Mini-Universal MATE-N-LOK 핀·소켓 (30–22 AWG)',
    electricalRating: '5 ~ 13A / 250V AC/DC (금도금 500회 체결)',
    positionsAndShells: 'Shell 8 (1~4핀) · Shell 11 (5~9핀)',
    sealingAndFeature: 'IP67 완전 방수 (수심 1m, 30분) · 1/4턴 락킹',
  },
  'MIL-C-5015 Style CPC': {
    series: 'MIL-C-5015 Style CPC',
    subtitle: 'MIL-C-5015 규격 상호 체결 호환 경량 플라스틱 시리즈',
    catalogPage: 7,
    summary:
      '기존 금속 쉘 MIL-C-5015(18-10, 20-14) 커넥터와 직접 상호 체결(Intermateable)되도록 설계된 경량·저비용 고강도 플라스틱 CPC입니다. 오결합 방지 키잉과 Type III+ 크림프 단자의 생산성을 동시에 제공합니다.',
    contactType: 'MIL-C-5015 연장형 Type III+ 핀 + 표준 Type III+ 소켓',
    electricalRating: '최대 13A (Size 16, 18–14 AWG 기준)',
    positionsAndShells: '10핀 (18-10) · 14핀 (20-14)',
    sealingAndFeature: '금속 MIL-C-5015 규격 직접 호환 · 경량화·원가 절감',
  },
};
