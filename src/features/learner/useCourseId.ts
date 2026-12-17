import { useAuth } from '@/stores/auth'
import { useCourse } from '@/stores/course'

export function useCourseId() {
  const user = useAuth((s) => s.user)
  const courseId = useCourse((s) => s.courseId)
  return courseId && user?.courseIds.includes(courseId) ? courseId : (user?.courseIds[0] ?? '')
}
