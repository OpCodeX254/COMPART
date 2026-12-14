import { useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { apiBaseUrl, readError } from "../../utils/authUtil";

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`${apiBaseUrl}/users/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email, password: password }),
      });

      if (!response.ok) {
        throw new Error(await readError(response, "Login failed."));
      }

      const data = await response.json();
      const accessToken = data.tokens.accessToken;
      localStorage.setItem("accessToken", accessToken);

      navigate("/home");
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Cannot reach the server."
          : err instanceof Error
            ? err.message
            : "Login failed.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleEmailChange = (e: ChangeEvent<HTMLInputElement>) => setEmail(e.target.value);
  const handlePasswordChange = (e: ChangeEvent<HTMLInputElement>) => setPassword(e.target.value);

  return (
    <div className="h-[82vh] flex justify-center items-center">
      <form
        onSubmit={handleLogin}
        className="w-full max-w-lg mx-auto flex-col bg-white p-8 rounded-lg shadow-lg"
        style={{ minHeight: "220px" }} // Optional: Adjust height as needed
      >
        <div className="mb-5">
          <label
            htmlFor="email"
            className="block mb-2 text-sm font-medium text-gray-900"
          >
            Email:
          </label>
          <input
            type="email"
            id="email"
            value={email}
            onChange={handleEmailChange}
            required
            className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full p-2.5"
          />
        </div>
        <div className="mb-5">
          <label
            htmlFor="password"
            className="block mb-2 text-sm font-medium text-gray-900"
          >
            Password:
          </label>
          <input
            type="password"
            id="password"
            value={password}
            onChange={handlePasswordChange}
            required
            className="bg-gray-50 border border-gray-300 text-gray-900 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full p-2.5"
          />
        </div>

        <hr className="mt-5 mb-5" />

        <button
          type="submit"
          disabled={isLoading}
          className="text-white bg-gradient-to-br from-green-400 to-blue-600 hover:bg-gradient-to-bl focus:ring-4 focus:outline-none focus:ring-green-200 dark:focus:ring-green-800 font-medium rounded-lg text-sm px-5 py-2.5 text-center mb-4 self-center"
        >
          {isLoading ? "Logging in..." : "Login"}
        </button>

        {error && <p className="text-red-700 text-center">{error}</p>}
      </form>
    </div>
  );
}

export default Login;
