/**
 * 공통 문제은행 (ERD: QUESTIONS). 직접 작성한 문항이며 유료 교재·공식 문제 원문은 넣지 않는다(R-3).
 *
 * - 문항은 객관식(mcq)과 서술형(essay) 두 종류이고, 각 문항은 단원 하나(unit_id)에 속한다.
 * - 단원별 확인 문제와 모의시험이 같은 문제은행을 쓴다. 모의시험은 과목의 활성 객관식에서 뽑는다.
 * - 객관식: 보기 2개 이상, 정답 1개(0부터 센 인덱스), 배점 1점, 해설 필수.
 * - 서술형: rubric 필수(항목 ID·평가 내용·배점·인정 조건). 배점 합 = 총배점. choices·correct_choice는 없다.
 * - source_refs(출제 근거)는 필수다. 목에서는 소속 단원의 첫 섹션 문서를 근거로 자동으로 채운다.
 * - private_grading_material은 서버 전용(응답에 넣지 않음).
 *
 * strict/lenient 키워드는 목 채점기 전용이다. 실제로는 rubric의 criterion·acceptedAnswer를 LLM 채점 노드에 넘긴다.
 */
import { MCQ_QUESTIONS } from './choiceQuestions'
import { defaultSourceRefs, type SourceRef } from './sourceRefs'

export type { SourceRef }


interface BankBase {
  id: string
  unitId: string
  prompt: string
  difficulty?: 'easy' | 'medium' | 'hard'
  isActive: boolean
  sourceRefs: SourceRef[]
}

export interface BankMcq extends BankBase {
  questionType: 'mcq'
  choices: string[]
  /** 0부터 센 정답 보기 번호 (제출 전 비공개) */
  correctChoice: number
  explanation: string
  maxScore: 1
  /** 서버 전용. keyTerms = 시험 중 정의를 물으면 정답 노출 우려가 있는 용어 */
  privateGradingMaterial?: { keyTerms?: string[] }
}

export interface RubricRow {
  rubricId: string
  criterion: string
  points: number
  /** 인정 조건 (서버 전용) */
  acceptedAnswer: string
  /** 목 채점기 전용: 최초 채점(엄격) 키워드 */
  strict: string[]
  /** 목 채점기 전용: 재평가(관대) 키워드 */
  lenient: string[]
}

export interface BankEssay extends BankBase {
  questionType: 'essay'
  rubric: RubricRow[]
  maxScore: number
}

export type BankQuestion = BankMcq | BankEssay

type EssayInput = { questionType: 'essay'; id: string; unitId: string; prompt: string; rubric: Omit<RubricRow, 'acceptedAnswer'>[] }

function essay(q: EssayInput): BankEssay {
  return {
    ...q,
    isActive: true,
    sourceRefs: defaultSourceRefs(q.unitId),
    rubric: q.rubric.map((r) => ({ ...r, acceptedAnswer: `${r.lenient.slice(0, 3).join(', ')} 등 같은 원리를 설명한 표현도 인정` })),
    maxScore: q.rubric.reduce((s, r) => s + r.points, 0),
  }
}

/** 한 회차의 문항 수와 그중 서술형 최대 개수 */
export const QUIZ_SESSION_SIZE = 20
export const ESSAYS_PER_SESSION = 2
/** 모의시험 한 회차의 객관식 문항 수 */
export const EXAM_SIZE = 10

export const ESSAY_QUESTIONS: BankEssay[] = ([
  /* ---------- 1단원: 글로벌 인프라 ---------- */
  {
    questionType: 'essay',
    id: 'q-saa-u1',
    unitId: 'saa-u1',
    prompt: '한 리전 안에 여러 가용 영역(AZ)을 두는 이유와, 애플리케이션을 배치할 때 이를 어떻게 활용해야 하는지 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: 'AZ가 물리적으로 격리되어 한 AZ의 장애가 다른 AZ로 번지지 않음을 설명', points: 2, strict: ['격리', '분리'], lenient: ['격리', '분리', '독립', '번지지', '영향을 주지'] },
      { rubricId: 'r2', criterion: '두 개 이상의 AZ에 분산 배치하는 방안을 제시', points: 3, strict: ['멀티 az', 'multi-az', '여러 az', '두 개 이상의 az'], lenient: ['여러 az', '두 개 이상', '분산', '나눠', '다른 az', '여러 가용'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u1-b',
    unitId: 'saa-u1',
    prompt: '서비스를 배포할 리전을 고를 때 고려해야 할 기준 두 가지를 쓰고, 각각 왜 중요한지 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: '사용자와의 거리(지연 시간)를 고려', points: 2, strict: ['지연 시간', 'latency'], lenient: ['지연', 'latency', '가까운', '거리', '응답 속도'] },
      { rubricId: 'r2', criterion: '데이터 규정 준수, 서비스 제공 여부, 비용 중 하나 이상을 고려', points: 2, strict: ['규정', '컴플라이언스', '요금'], lenient: ['규정', '법', '컴플라이언스', '비용', '요금', '가격', '지원하는 서비스', '서비스 제공'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u1-c',
    unitId: 'saa-u1',
    prompt: '엣지 로케이션이 무엇이며, 정적 콘텐츠를 전 세계 사용자에게 제공할 때 어떤 이점이 있는지 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: '사용자 가까이에 콘텐츠를 캐시하는 거점임을 설명', points: 2, strict: ['캐시'], lenient: ['캐시', '복사본', '가까운 곳', '가까이'] },
      { rubricId: 'r2', criterion: '지연 감소 또는 원본 부하 감소 효과를 설명', points: 2, strict: ['지연', '부하'], lenient: ['지연', '빠르', '부하', '원본 서버', '트래픽 감소'] },
    ],
  },

  /* ---------- 2단원: IAM ---------- */
  {
    questionType: 'essay',
    id: 'q-saa-u2',
    unitId: 'saa-u2',
    prompt: '최소 권한 원칙이 무엇인지 설명하고, EC2 인스턴스의 애플리케이션이 S3에 접근할 때 액세스 키 대신 무엇을 사용해야 하는지 쓰시오.',
    rubric: [
      { rubricId: 'r1', criterion: '작업에 필요한 권한만 부여한다는 원칙을 설명', points: 2, strict: ['필요한 권한만', '최소한의 권한'], lenient: ['필요한 권한만', '최소한', '꼭 필요한', '필요한 것만'] },
      { rubricId: 'r2', criterion: 'IAM 역할(인스턴스 프로파일)을 연결해 임시 자격 증명을 사용', points: 2, strict: ['인스턴스 프로파일'], lenient: ['인스턴스 프로파일', '역할', 'role', '임시 자격'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u2-b',
    unitId: 'saa-u2',
    prompt: 'AWS 루트 계정을 보호하기 위해 해야 할 조치 두 가지를 쓰시오.',
    rubric: [
      { rubricId: 'r1', criterion: 'MFA를 설정', points: 2, strict: ['mfa'], lenient: ['mfa', '다중 인증', '2단계', 'otp'] },
      { rubricId: 'r2', criterion: '일상 작업에 루트를 쓰지 않고 IAM 사용자·역할을 사용(루트 액세스 키 삭제 포함)', points: 2, strict: ['iam 사용자', '액세스 키 삭제'], lenient: ['iam 사용자', '관리자 사용자', '평소에는', '일상', '액세스 키', '쓰지 않'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u2-c',
    unitId: 'saa-u2',
    prompt: '개발자 10명에게 같은 권한을 줘야 한다. 사용자마다 정책을 붙이는 것보다 나은 방법과 그 이유를 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: 'IAM 그룹을 만들어 정책을 그룹에 연결', points: 2, strict: ['그룹'], lenient: ['그룹', 'group', '묶어'] },
      { rubricId: 'r2', criterion: '권한 변경·관리가 한곳에서 일관되게 이루어짐을 설명', points: 2, strict: ['한 번에', '일괄'], lenient: ['한 번에', '일괄', '한곳', '관리가 쉽', '일관', '실수'] },
    ],
  },

  /* ---------- 3단원: VPC ---------- */
  {
    questionType: 'essay',
    id: 'q-saa-u3',
    unitId: 'saa-u3',
    prompt: '보안 그룹과 네트워크 ACL의 차이를 상태 저장 여부와 적용 범위 관점에서 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: '보안 그룹은 상태 저장(stateful), NACL은 상태 비저장(stateless)', points: 2, strict: ['stateful', '상태 저장'], lenient: ['stateful', '상태 저장', '응답은 자동', '응답 트래픽'] },
      { rubricId: 'r2', criterion: '보안 그룹은 인스턴스(ENI) 단위, NACL은 서브넷 단위', points: 2, strict: ['eni', '서브넷 단위'], lenient: ['eni', '서브넷 단위', '인스턴스 단위', '서브넷에 적용', '인스턴스에 적용'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u3-b',
    unitId: 'saa-u3',
    prompt: '프라이빗 서브넷의 서버가 외부 API를 호출해야 한다. 인터넷에서 서버로 들어오는 연결은 막으면서 나가는 연결만 허용하려면 어떻게 구성해야 하는가?',
    rubric: [
      { rubricId: 'r1', criterion: '퍼블릭 서브넷에 NAT 게이트웨이를 둠', points: 2, strict: ['nat 게이트웨이', 'nat gateway'], lenient: ['nat'] },
      { rubricId: 'r2', criterion: '프라이빗 서브넷 라우팅 테이블의 기본 경로(0.0.0.0/0)를 NAT로 지정', points: 2, strict: ['라우팅 테이블', '0.0.0.0/0'], lenient: ['라우팅', '0.0.0.0/0', '기본 경로', '경로를'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u3-c',
    unitId: 'saa-u3',
    prompt: '프라이빗 서브넷의 EC2가 S3에 접근할 때 NAT를 거치지 않게 하는 방법과, 그렇게 했을 때의 이점을 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: 'S3용 게이트웨이 VPC 엔드포인트를 사용', points: 2, strict: ['vpc 엔드포인트', 'gateway endpoint'], lenient: ['엔드포인트', 'endpoint'] },
      { rubricId: 'r2', criterion: 'NAT 데이터 처리 비용 절감 또는 트래픽이 AWS 내부망에 머묾', points: 2, strict: ['비용', '내부망'], lenient: ['비용', '요금', '내부', '인터넷을 거치지', '외부로 나가지'] },
    ],
  },

  /* ---------- 4단원: 고가용성 컴퓨팅 ---------- */
  {
    questionType: 'essay',
    id: 'q-saa-u4',
    unitId: 'saa-u4',
    prompt: 'API 파드 두 개가 같은 워커 노드에 있다. 이 워커가 멈추면 어떤 문제가 생기며, 어떻게 배치해야 하는가?',
    rubric: [
      { rubricId: 'r1', criterion: '두 파드가 동시에 중단될 수 있음을 설명', points: 2, strict: ['동시', '한꺼번에', '함께', '모두 중단'], lenient: ['동시', '한꺼번에', '함께', '모두', '둘 다'] },
      { rubricId: 'r2', criterion: '서로 다른 워커에 분산하는 방안을 제시', points: 3, strict: ['안티어피니티', 'anti-affinity', 'antiaffinity', 'topologyspread'], lenient: ['안티어피니티', 'anti-affinity', 'topologyspread', '다른 서버', '다른 노드', '다른 워커', '서로 다른', '분산'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u4-b',
    unitId: 'saa-u4',
    prompt: 'Auto Scaling 그룹에서 최소·원하는·최대 용량이 각각 무엇을 뜻하는지 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: '최소는 항상 유지할 인스턴스 수, 최대는 늘릴 수 있는 상한', points: 2, strict: ['항상 유지', '상한'], lenient: ['항상', '최소한', '상한', '넘지', '이상 늘리지'] },
      { rubricId: 'r2', criterion: '원하는 용량은 현재 맞추려는 목표 개수', points: 2, strict: ['목표'], lenient: ['목표', '현재', '맞추', '유지하려는'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u4-c',
    unitId: 'saa-u4',
    prompt: '로드 밸런서의 상태 확인(health check)이 실패한 대상에 대해 어떤 일이 일어나며, Auto Scaling과 함께 쓰면 무엇이 좋아지는지 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: '실패한 대상으로 트래픽을 보내지 않음', points: 2, strict: ['트래픽을 보내지'], lenient: ['보내지 않', '제외', '빼고', '라우팅하지'] },
      { rubricId: 'r2', criterion: 'Auto Scaling이 비정상 인스턴스를 교체해 용량을 복구', points: 2, strict: ['교체'], lenient: ['교체', '새 인스턴스', '다시 띄', '복구', '대체'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-x1',
    unitId: 'saa-u4',
    prompt: '웹 서버 4대를 한 AZ에 모두 두었다. 이 구성의 위험과, AZ 장애에도 서비스를 유지하려면 어떻게 바꿔야 하는지 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: 'AZ 하나의 장애로 전체 서비스가 중단될 수 있음', points: 2, strict: ['단일 장애', '전체 중단'], lenient: ['단일', '전체', '모두 멈', '서비스 중단', '한꺼번에'] },
      { rubricId: 'r2', criterion: '두 개 이상 AZ에 나누고 로드 밸런서로 분산', points: 3, strict: ['멀티 az', '여러 az'], lenient: ['여러 az', '두 개 이상', '다른 az', '나눠', '분산', '로드 밸런서'] },
    ],
  },

  /* ---------- 5단원: S3 ---------- */
  {
    questionType: 'essay',
    id: 'q-saa-u5',
    unitId: 'saa-u5',
    prompt: '자주 읽지 않지만 필요할 때 바로 꺼내야 하는 로그를 S3에 보관하려 한다. 적절한 스토리지 클래스와 비용을 줄이는 방법을 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: 'Standard-IA 또는 Intelligent-Tiering 선택', points: 2, strict: ['standard-ia', 'intelligent-tiering'], lenient: ['standard-ia', ' ia', 'intelligent', '자동으로 계층'] },
      { rubricId: 'r2', criterion: '수명 주기 규칙으로 이동·삭제', points: 2, strict: ['수명 주기', 'lifecycle'], lenient: ['수명 주기', 'lifecycle', '일정 기간', '자동으로 삭제', 'glacier'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u5-b',
    unitId: 'saa-u5',
    prompt: '실수로 S3 객체를 덮어쓰거나 삭제했을 때 되살릴 수 있도록 하려면 무엇을 켜야 하며, 그때 비용 측면에서 주의할 점은 무엇인가?',
    rubric: [
      { rubricId: 'r1', criterion: '버전 관리(versioning)를 활성화', points: 2, strict: ['버전 관리', 'versioning'], lenient: ['버전', 'versioning'] },
      { rubricId: 'r2', criterion: '이전 버전도 저장 용량으로 과금되므로 수명 주기로 정리', points: 2, strict: ['이전 버전', '수명 주기'], lenient: ['이전 버전', '예전 버전', '쌓', '용량', '수명 주기', 'lifecycle'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u5-c',
    unitId: 'saa-u5',
    prompt: '회사 버킷이 실수로 공개되지 않도록 계정 수준에서 막는 방법과, 정적 웹 콘텐츠를 안전하게 공개해야 할 때의 대안을 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: '퍼블릭 액세스 차단(Block Public Access)을 계정·버킷에 설정', points: 2, strict: ['퍼블릭 액세스 차단', 'block public access'], lenient: ['퍼블릭 액세스', '공개 차단', 'block public'] },
      { rubricId: 'r2', criterion: 'CloudFront와 원본 접근 제어(OAC)로 버킷은 비공개로 유지', points: 2, strict: ['cloudfront', 'oac'], lenient: ['cloudfront', 'oac', 'cdn', '비공개로 두고'] },
    ],
  },

  /* ---------- 6단원: RDS ---------- */
  {
    questionType: 'essay',
    id: 'q-saa-u6',
    unitId: 'saa-u6',
    prompt: 'RDS Multi-AZ와 읽기 전용 복제본의 목적 차이를 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: 'Multi-AZ는 장애 조치(가용성) 목적', points: 2, strict: ['장애 조치', 'failover'], lenient: ['장애 조치', 'failover', '가용성', '대기 인스턴스'] },
      { rubricId: 'r2', criterion: '읽기 전용 복제본은 읽기 부하 분산 목적', points: 2, strict: ['읽기 부하', '읽기 트래픽'], lenient: ['읽기 부하', '읽기 트래픽', '읽기 분산', '조회 분산', '읽기 성능'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-u6-b',
    unitId: 'saa-u6',
    prompt: 'RDS 자동 백업과 수동 스냅샷의 차이를 보관 기간과 복구 방식 관점에서 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: '자동 백업은 보존 기간이 지나면 삭제, 수동 스냅샷은 직접 지울 때까지 유지', points: 2, strict: ['보존 기간', '직접 삭제'], lenient: ['보존 기간', '기간이 지나', '자동으로 삭제', '직접 지울', '계속 남'] },
      { rubricId: 'r2', criterion: '자동 백업은 특정 시점 복구(PITR)가 가능', points: 2, strict: ['특정 시점', 'point-in-time'], lenient: ['특정 시점', 'point-in-time', 'pitr', '원하는 시점'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-saa-x2',
    unitId: 'saa-u6',
    prompt: 'RDS를 프라이빗 서브넷에 두고 애플리케이션 서버만 접속하게 하려면 보안 그룹을 어떻게 설정해야 하는지 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: 'DB 포트만 인바운드로 허용', points: 2, strict: ['5432', '3306', 'db 포트'], lenient: ['5432', '3306', '포트', '필요한 포트만'] },
      { rubricId: 'r2', criterion: '출발지를 앱 서버 보안 그룹으로 지정(IP 대역 대신)', points: 2, strict: ['보안 그룹을 출발지', '소스 보안 그룹'], lenient: ['보안 그룹을', '앱 서버만', '출발지', '소스'] },
    ],
  },

  /* ---------- K8S-101 ---------- */
  {
    questionType: 'essay',
    id: 'q-kube-u1',
    unitId: 'kube-u1',
    prompt: '디플로이먼트가 파드를 직접 만드는 것보다 나은 점을 두 가지 쓰시오.',
    rubric: [
      { rubricId: 'r1', criterion: '원하는 복제본 수 유지', points: 2, strict: ['복제본 수', '레플리카'], lenient: ['복제본', '레플리카', '개수 유지'] },
      { rubricId: 'r2', criterion: '롤링 업데이트·롤백', points: 2, strict: ['롤링 업데이트', '롤백'], lenient: ['롤링', '롤백', '무중단'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-kube-u1-b',
    unitId: 'kube-u1',
    prompt: '디플로이먼트, 레플리카셋, 파드의 관계를 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: '디플로이먼트가 레플리카셋을 만들고 관리', points: 2, strict: ['레플리카셋을 관리', '레플리카셋을 만든'], lenient: ['레플리카셋', 'replicaset'] },
      { rubricId: 'r2', criterion: '레플리카셋이 지정한 수만큼 파드를 유지', points: 2, strict: ['파드 수를 유지'], lenient: ['파드', '개수', '유지'] },
    ],
  },
  {
    questionType: 'essay',
    id: 'q-kube-u1-c',
    unitId: 'kube-u1',
    prompt: 'readiness probe와 liveness probe가 실패했을 때 각각 어떤 일이 일어나는지 설명하시오.',
    rubric: [
      { rubricId: 'r1', criterion: 'readiness 실패 시 서비스 엔드포인트에서 제외(트래픽 미전달)', points: 2, strict: ['엔드포인트에서 제외'], lenient: ['제외', '트래픽', '보내지 않'] },
      { rubricId: 'r2', criterion: 'liveness 실패 시 컨테이너 재시작', points: 2, strict: ['재시작'], lenient: ['재시작', 'restart', '다시 시작'] },
    ],
  },
] as EssayInput[]).map(essay)

export const QUESTION_BANK: BankQuestion[] = [...ESSAY_QUESTIONS, ...MCQ_QUESTIONS]
export const findQuestion = (id: string) => QUESTION_BANK.find((q) => q.id === id)
