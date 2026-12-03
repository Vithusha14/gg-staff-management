import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Forgot password | Global Guidance Staff Portal",
};

export const instant = false;

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
