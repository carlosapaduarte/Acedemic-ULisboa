const VISITED_KEY = "challenge_visited";
const LOGGED_OUT_KEY = "challenge_explicit_logout";
const ATTEMPT_KEY = "challenge_sso_attempted";

export function markVisitAuthenticated() {
  localStorage.setItem(VISITED_KEY, "true");
  markAuthenticationSucceeded();
}

export function markAuthenticationSucceeded() {
  localStorage.removeItem(LOGGED_OUT_KEY);
  sessionStorage.removeItem(ATTEMPT_KEY);
}

export function markExplicitLogout() {
  localStorage.setItem(LOGGED_OUT_KEY, "true");
  sessionStorage.removeItem(ATTEMPT_KEY);
}

export function returningVisitAction(): "welcome" | "manual" | "sso" {
  if (localStorage.getItem(LOGGED_OUT_KEY) === "true") return "manual";
  if (localStorage.getItem(VISITED_KEY) !== "true") return "welcome";
  if (sessionStorage.getItem(ATTEMPT_KEY) === "true") return "manual";
  sessionStorage.setItem(ATTEMPT_KEY, "true");
  return "sso";
}
