import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

/** 수강생이 현재 보고 있는 과목 */
export const useCourse = create<{ courseId: string | null; setCourseId: (id: string) => void }>()(
  persist((set) => ({ courseId: null, setCourseId: (courseId) => set({ courseId }) }), {
    name: 'lms-course',
    storage: createJSONStorage(() => sessionStorage),
  }),
)
