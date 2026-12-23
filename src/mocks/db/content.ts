/**
 * 목 학습 콘텐츠 (직접 작성한 요약 자료. 유료 교재·공식 문제 원문 미포함 — R-3)
 */
import type { Course, Section } from '@/api/types'

export const COURSES: Course[] = [
  { id: 'saa', title: 'AWS SAA-C03 자격시험 대비' },
  { id: 'kube', title: '쿠버네티스 기초 (K8S-101)' },
]

/**
 * 목 시드 섹션. `source`는 목 튜터·출제가 근거 문서를 흉내 내기 위한 값이며 API로는 내보내지 않는다.
 * 관리자가 일괄 등록한 섹션은 문서와 무관하므로 `source`가 없다 (근거는 업로드한 문서에서만 찾는다)
 */
export type SeedSection = Omit<Section, 'sortOrder'> & {
  /** 일괄 등록 때 같은 섹션을 식별하는 키 (ERD: SECTIONS.key). 없으면 id */
  key?: string
  source?: { docId: string; docVersion: number; title: string }
}

export interface SeedUnit {
  id: string
  courseId: string
  sortOrder: number
  title: string
  summary: string
  isActive?: boolean
  /** sortOrder는 배열 순서로 정한다 */
  sections: SeedSection[]
}

/** 섹션에 표시 순서(sortOrder)를 붙여 API 형태로 */
export const toSections = (u: SeedUnit): Section[] =>
  u.sections.map(({ source: _source, key: _key, ...s }, i) => ({ ...s, sortOrder: i + 1 }))

const src = (docId: string, title: string) => ({ docId, docVersion: 1, title })

export const UNITS: SeedUnit[] = [
  {
    id: 'saa-u1',
    courseId: 'saa',
    sortOrder: 1,
    title: '글로벌 인프라: 리전과 가용 영역',
    summary: '리전, 가용 영역(AZ), 엣지 로케이션의 관계와 배치 기준',
    sections: [
      {
        id: 'saa-u1-s1',
        title: '리전과 가용 영역',
        kind: 'lesson',
        source: src('doc-global-infra', '글로벌 인프라 개요'),
        body: `## 리전
리전은 지리적으로 떨어진 AWS 데이터센터 묶음이다. 데이터 주권, 지연 시간, 서비스 제공 여부, 비용을 기준으로 리전을 고른다.

## 가용 영역(AZ)
가용 영역은 한 리전 안에서 전력·냉각·네트워크가 분리된 하나 이상의 데이터센터다. AZ끼리는 지연이 짧은 전용 네트워크로 연결된다.
- 한 AZ의 장애가 다른 AZ로 번지지 않도록 물리적으로 격리되어 있다.
- 고가용성이 필요하면 애플리케이션을 두 개 이상의 AZ에 분산 배치한다.
- 서울 리전(ap-northeast-2)은 여러 AZ를 제공한다.`,
      },
      {
        id: 'saa-u1-s2',
        title: '엣지 로케이션과 CloudFront',
        kind: 'lesson',
        source: src('doc-global-infra', '글로벌 인프라 개요'),
        body: `엣지 로케이션은 사용자와 가까운 위치에서 콘텐츠를 캐시해 응답 지연을 줄인다. CloudFront는 엣지 로케이션을 이용하는 CDN 서비스다.
- 정적 콘텐츠는 엣지에서 캐시하고, 동적 요청은 오리진으로 전달한다.
- 오리진 접근 제어(OAC)로 S3 버킷을 CloudFront에서만 읽도록 제한할 수 있다.`,
      },
      {
        id: 'saa-u1-s3',
        title: '실습: 리전 선택 체크리스트',
        kind: 'lab',
        source: src('doc-lab-region', '실습 가이드 - 리전 선택'),
        body: `1. 규제상 데이터가 머물러야 하는 국가를 확인한다.
2. 주요 사용자와의 지연 시간을 측정한다.
3. 필요한 서비스가 해당 리전에서 제공되는지 확인한다.
4. 같은 구성의 리전별 비용을 비교한다.`,
      },
    ],
  },
  {
    id: 'saa-u2',
    courseId: 'saa',
    sortOrder: 2,
    title: 'IAM과 보안 기본',
    summary: '사용자·그룹·역할, 최소 권한 원칙, 루트 계정 보호',
    sections: [
      {
        id: 'saa-u2-s1',
        title: 'IAM 사용자·그룹·역할',
        kind: 'lesson',
        source: src('doc-iam', 'IAM 핵심 정리'),
        body: `IAM 사용자는 사람이나 애플리케이션의 장기 자격 증명이다. 그룹은 사용자에게 정책을 묶어 부여한다.
IAM 역할은 임시 자격 증명을 발급하는 주체로, EC2·Lambda 같은 AWS 서비스나 다른 계정이 맡는다(AssumeRole).
- EC2에서 S3에 접근할 때는 액세스 키를 인스턴스에 저장하지 않고, 인스턴스 프로파일로 IAM 역할을 연결한다.
- EKS 파드는 IRSA로 서비스 계정별 역할을 받는다.`,
      },
      {
        id: 'saa-u2-s2',
        title: '최소 권한 원칙과 정책',
        kind: 'lesson',
        source: src('doc-iam', 'IAM 핵심 정리'),
        body: `최소 권한 원칙은 작업에 꼭 필요한 권한만 부여하는 것이다.
- 정책은 Effect, Action, Resource, Condition으로 구성된다.
- 명시적 Deny는 어떤 Allow보다 우선한다.
- 처음에는 좁게 주고, 액세스 분석기로 실제 사용 권한을 확인해 조정한다.`,
      },
      {
        id: 'saa-u2-s3',
        title: '참고: 루트 계정과 MFA',
        kind: 'reference',
        source: src('doc-iam-root', '루트 계정 보호 가이드'),
        body: `루트 계정은 일상 작업에 쓰지 않는다. MFA를 켜고 액세스 키를 만들지 않는다. 결제·계정 해지처럼 루트만 가능한 작업에만 사용한다.`,
      },
    ],
  },
  {
    id: 'saa-u3',
    courseId: 'saa',
    sortOrder: 3,
    title: 'VPC 네트워킹',
    summary: '서브넷·라우팅, 보안 그룹과 NACL, NAT와 VPC 엔드포인트',
    sections: [
      {
        id: 'saa-u3-s1',
        title: '서브넷과 라우팅',
        kind: 'lesson',
        source: src('doc-vpc', 'VPC 설계 가이드'),
        body: `VPC는 하나의 리전에 만들고, 서브넷은 하나의 AZ에 속한다.
- 퍼블릭 서브넷: 라우팅 테이블에 인터넷 게이트웨이(IGW) 경로가 있다.
- 프라이빗 서브넷: IGW 경로가 없고, 외부로 나갈 때 NAT 게이트웨이를 거친다.
- 고가용성을 위해 같은 역할의 서브넷을 두 AZ에 하나씩 만든다.`,
      },
      {
        id: 'saa-u3-s2',
        title: '보안 그룹과 네트워크 ACL',
        kind: 'lesson',
        source: src('doc-vpc', 'VPC 설계 가이드'),
        body: `보안 그룹은 인스턴스(ENI) 단위의 상태 저장(stateful) 방화벽이다. 허용 규칙만 있고, 들어온 요청의 응답은 자동으로 허용된다.
네트워크 ACL은 서브넷 단위의 상태 비저장(stateless) 방화벽이다. 허용과 거부 규칙이 있고 번호 순서대로 평가하며, 응답 트래픽도 따로 허용해야 한다.
- 보안 그룹 인바운드를 0.0.0.0/0으로 모두 열면 인터넷 전체에서 접근할 수 있어 공격 표면이 커진다.
- ALB만 퍼블릭에 열고, 앱 보안 그룹은 ALB 보안 그룹을 출발지로 지정한다.`,
      },
      {
        id: 'saa-u3-s3',
        title: 'NAT 게이트웨이와 VPC 엔드포인트',
        kind: 'reference',
        source: src('doc-vpc-endpoints', 'VPC 엔드포인트 참고'),
        body: `NAT 게이트웨이는 프라이빗 서브넷의 리소스가 인터넷으로 나갈 수 있게 한다. AZ 장애에 대비하려면 AZ마다 NAT를 두지만 비용이 늘어난다.
VPC 엔드포인트는 S3·ECR 같은 AWS 서비스에 인터넷을 거치지 않고 접근한다. S3·DynamoDB는 게이트웨이형, 대부분 서비스는 인터페이스형(PrivateLink)이다.`,
      },
    ],
  },
  {
    id: 'saa-u4',
    courseId: 'saa',
    sortOrder: 4,
    title: '고가용성 컴퓨팅',
    summary: 'Auto Scaling, 로드 밸런서, 컨테이너 워크로드 분산 배치',
    sections: [
      {
        id: 'saa-u4-s1',
        title: 'EC2 Auto Scaling',
        kind: 'lesson',
        source: src('doc-ha', '고가용성 아키텍처'),
        body: `Auto Scaling 그룹은 최소·원하는·최대 용량을 유지하고, 상태 검사에 실패한 인스턴스를 교체한다.
- 여러 AZ의 서브넷을 지정하면 AZ 간에 인스턴스를 고르게 분산한다.
- 대상 추적 정책으로 CPU 사용률 같은 지표를 기준으로 늘리고 줄인다.`,
      },
      {
        id: 'saa-u4-s2',
        title: 'Elastic Load Balancing',
        kind: 'lesson',
        source: src('doc-ha', '고가용성 아키텍처'),
        body: `ALB는 HTTP/HTTPS(L7) 요청을 경로·호스트 기준으로 대상 그룹에 나눈다. NLB는 TCP/UDP(L4)를 처리한다.
- 로드 밸런서는 두 개 이상의 AZ 서브넷에 걸쳐 만든다.
- 상태 검사에 실패한 대상에는 요청을 보내지 않는다.`,
      },
      {
        id: 'saa-u4-s3',
        title: '컨테이너 워크로드의 분산 배치',
        kind: 'lesson',
        source: src('doc-eks-ha', 'EKS 고가용성 배치'),
        body: `복제본이 두 개여도 같은 워커 노드에 있으면, 그 노드가 멈출 때 두 파드가 동시에 중단된다.
- 복제본을 서로 다른 워커 노드에 분산 배치해야 한 대가 멈춰도 서비스가 유지된다.
- 쿠버네티스에서는 파드 안티어피니티(podAntiAffinity)나 topologySpreadConstraints로 노드·AZ 단위 분산을 지정한다.
- PodDisruptionBudget으로 유지보수 중 동시에 내려가는 파드 수를 제한한다.`,
      },
    ],
  },
  {
    id: 'saa-u5',
    courseId: 'saa',
    sortOrder: 5,
    title: 'S3 스토리지',
    summary: '스토리지 클래스, 버전 관리와 수명 주기, 퍼블릭 접근 차단',
    sections: [
      {
        id: 'saa-u5-s1',
        title: '스토리지 클래스',
        kind: 'lesson',
        source: src('doc-s3', 'S3 핵심 정리'),
        body: `S3 Standard는 자주 읽는 데이터, Standard-IA는 자주 읽지 않지만 빠르게 꺼내야 하는 데이터, Glacier 계열은 보관용이다.
- Intelligent-Tiering은 접근 패턴에 따라 자동으로 계층을 옮긴다.`,
      },
      {
        id: 'saa-u5-s2',
        title: '버전 관리와 수명 주기',
        kind: 'lesson',
        source: src('doc-s3', 'S3 핵심 정리'),
        body: `버전 관리를 켜면 덮어쓰기·삭제 전 버전을 보존한다. 수명 주기 규칙으로 일정 기간이 지난 객체를 다른 클래스로 옮기거나 삭제한다.`,
      },
      {
        id: 'saa-u5-s3',
        title: '퍼블릭 접근 차단',
        kind: 'reference',
        source: src('doc-s3-security', 'S3 보안 설정'),
        body: `계정·버킷 수준의 퍼블릭 액세스 차단을 켜 두고, 외부 공개는 CloudFront와 OAC로 처리한다. 버킷 정책은 최소 권한으로 작성한다.`,
      },
    ],
  },
  {
    id: 'saa-u6',
    courseId: 'saa',
    sortOrder: 6,
    title: '데이터베이스: RDS',
    summary: 'Multi-AZ와 읽기 전용 복제본, 백업과 복구',
    sections: [
      {
        id: 'saa-u6-s1',
        title: 'Multi-AZ와 읽기 전용 복제본',
        kind: 'lesson',
        source: src('doc-rds', 'RDS 가용성'),
        body: `Multi-AZ는 다른 AZ에 동기식 대기 인스턴스를 두고 장애 시 자동 장애 조치한다. 가용성을 위한 기능이며 읽기 부하 분산용이 아니다.
읽기 전용 복제본은 비동기 복제로 읽기 트래픽을 분산한다.`,
      },
      {
        id: 'saa-u6-s2',
        title: '백업과 스냅샷',
        kind: 'lesson',
        source: src('doc-rds', 'RDS 가용성'),
        body: `자동 백업은 보존 기간 안에서 특정 시점 복구(PITR)를 지원한다. 수동 스냅샷은 직접 삭제할 때까지 남는다.`,
      },
    ],
  },
  {
    id: 'kube-u1',
    courseId: 'kube',
    sortOrder: 1,
    title: '파드와 디플로이먼트',
    summary: '파드, 레플리카셋, 디플로이먼트의 관계',
    sections: [
      {
        id: 'kube-u1-s1',
        title: '파드',
        kind: 'lesson',
        source: src('doc-k8s-pod', '쿠버네티스 워크로드'),
        body: `파드는 쿠버네티스가 배포하는 가장 작은 단위로, 하나 이상의 컨테이너가 네트워크와 저장소를 공유한다.`,
      },
      {
        id: 'kube-u1-s2',
        title: '디플로이먼트',
        kind: 'lesson',
        source: src('doc-k8s-pod', '쿠버네티스 워크로드'),
        body: `디플로이먼트는 레플리카셋을 관리해 원하는 파드 수를 유지하고, 롤링 업데이트와 롤백을 제공한다.`,
      },
    ],
  },
]

/* 모의시험 문항은 공통 문제은행(questionBank.ts)의 객관식에서 뽑는다. */

export const EXAM_RULES =
  '시험 중 AI 튜터는 용어·개념 설명만 허용합니다. 문항의 정답, 보기 번호, 문항이 직접 묻는 용어의 정의는 답하지 않습니다.'
