/** Текст помилки на сторінці входу за кодом CredentialsSignin (`invalid` або `locked:N`). */
export function loginErrorMessage(code: string | undefined): string {
  const locked = /^locked:(\d+)$/.exec(code ?? "");
  if (locked) {
    return `Забагато невдалих спроб. Спробуйте через ${locked[1]} хв.`;
  }
  return "Невірний email або пароль.";
}
