export function cleanRecord(record: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== "")
  );
}

export function toErrorMessage(error: unknown) {
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    if (message.includes("email rate limit exceeded")) {
      return "Supabase ha limitado temporalmente los emails de registro. Espera unos minutos o desactiva Confirm email en Supabase > Authentication > Providers > Email para pruebas.";
    }
    if (message.includes("email not confirmed")) {
      return "Falta confirmar el email. Revisa el correo o desactiva Confirm email en Supabase mientras pruebas.";
    }
    if (message.includes("invalid login credentials")) {
      return "Email o password incorrectos. Si acabas de crear la cuenta, puede faltar confirmar el correo.";
    }
    return error.message;
  }
  return "Error desconocido.";
}
