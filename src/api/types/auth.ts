import type { Role } from './common'

export interface User {
  id: string
  name: string
  email: string
  role: Role
  /** 수강생: 수강 과목, 강사: 담당 과목, 관리자: 빈 배열 */
  courseIds: string[]
}

export interface LoginRequest {
  email: string
  password: string
}

export interface LoginResponse {
  token: string
  user: User
}

/** 로그인 화면의 테스트 계정 선택기용 (목 전용 엔드포인트) */
export interface TestAccount {
  email: string
  name: string
  role: Role
  description: string
}
