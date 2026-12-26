export type Signup = { id: number; name: string | null; method: string; device: string | null; completed_at: string }
export type SignupPage = { count: number; signups: Signup[] }

const METHODS: Record<string, string> = { apple: "with Apple", google: "with Google", email: "with email", phone: "with a phone number" }

/** "with Apple · iPhone 17 Pro" */
export const signupDetail = (signup: Signup) => [METHODS[signup.method], signup.device].filter(Boolean).join(" · ")
