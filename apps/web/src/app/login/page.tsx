import type { Metadata } from "next";

import { AuthForm } from "@/components/auth/AuthForm";

export const metadata: Metadata = {
  title: "Log in · HireVue AI",
};

export default function LoginPage() {
  return <AuthForm mode="login" />;
}
