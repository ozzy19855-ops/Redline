// C++ source pieces wrapped around learner code when grading.

/** Standard headers compiled once into a precompiled header, so each check compiles in about a second. */
export const PCH_HEADERS = [
  "algorithm", "array", "bitset", "cassert", "cctype", "chrono", "climits", "cmath", "compare", "concepts", "cstdint",
  "cstdio", "cstdlib", "cstring", "deque", "expected", "format", "functional", "initializer_list", "iomanip",
  "iostream", "iterator", "limits", "list", "map", "memory", "numeric", "optional", "queue", "random", "ranges",
  "set", "span", "sstream", "stack", "string", "string_view", "tuple", "type_traits", "unordered_map",
  "unordered_set", "utility", "variant", "vector",
];

export const PCH_SOURCE = PCH_HEADERS.map((h) => `#include <${h}>`).join("\n") + "\n";

export const CPP_FLAGS = ["-std=c++23", "-fno-exceptions", "-fno-color-diagnostics", "-fno-strict-return", "-Wl,-z,stack-size=8388608"];

/** Goes before the learner's code in grade mode. `main` is renamed so the checks can call it. */
export const GRADE_PRELUDE = `extern int redline_user_main() __attribute__((weak));
#define main redline_user_main
#line 1 "main.cpp"
`;

/** Goes after the learner's code in grade mode: a tiny test framework plus the lesson's checks. */
export function gradeEpilogue(opts: { source: string; rawSource: string; stdin: string; lenient: boolean; testCode: string }): string {
  return `
#undef main
#line 1 "redline"
namespace redline {
struct TestCase { const char* name; void (*fn)(); };
inline std::vector<TestCase>& registry() { static std::vector<TestCase> r; return r; }
struct Reg { Reg(const char* n, void (*f)()) { registry().push_back({n, f}); } };
inline bool failed = false;
inline std::string failure;
inline const bool lenient = ${opts.lenient ? "true" : "false"};
inline const std::string source = ${rawLiteral(opts.source)};
inline const std::string rawSource = ${rawLiteral(opts.rawSource)};
inline const std::string stdinText = ${rawLiteral(opts.stdin)};
inline void fail(const std::string& message) { if (!failed) { failed = true; failure = message; } }
inline std::string escape(const std::string& s) {
  std::string out;
  for (char c : s) { if (c == '\\n') out += "\\\\n"; else if (c == '\\\\') out += "\\\\\\\\"; else out += c; }
  return out;
}
inline void emit(const std::string& line) { std::fflush(stdout); std::printf("\\x1eRL|%s\\n", line.c_str()); std::fflush(stdout); }

template <class T> std::string show(const T& v);
inline std::string quote(std::string_view s) { return "\\"" + std::string(s) + "\\""; }
template <class T> concept Streamable = requires(std::ostream& os, const T& v) { os << v; };
template <class T> concept Range = requires(const T& v) { std::begin(v); std::end(v); };
template <class T> struct is_pair : std::false_type {};
template <class A, class B> struct is_pair<std::pair<A, B>> : std::true_type {};
template <class T> struct is_optional : std::false_type {};
template <class A> struct is_optional<std::optional<A>> : std::true_type {};

template <class T> std::string show(const T& v) {
  using U = std::remove_cvref_t<T>;
  if constexpr (std::is_same_v<U, bool>) return v ? "true" : "false";
  else if constexpr (std::is_same_v<U, char>) return std::string("'") + v + "'";
  else if constexpr (std::is_convertible_v<const U&, std::string_view>) return quote(std::string_view(v));
  else if constexpr (std::is_arithmetic_v<U>) { std::ostringstream os; os << +v; return os.str(); }
  else if constexpr (std::is_same_v<U, std::nullopt_t>) return "nullopt";
  else if constexpr (is_optional<U>::value) return v ? show(*v) : std::string("nullopt");
  else if constexpr (is_pair<U>::value) return "(" + show(v.first) + ", " + show(v.second) + ")";
  else if constexpr (Range<U>) {
    std::string out = "{";
    bool first = true;
    for (const auto& item : v) {
      if (!first) out += ", ";
      first = false;
      using I = std::remove_cvref_t<decltype(item)>;
      if constexpr (is_pair<I>::value) out += show(item.first) + ": " + show(item.second);
      else out += show(item);
    }
    return out + "}";
  }
  else if constexpr (Streamable<U>) { std::ostringstream os; os << v; return os.str(); }
  else return "(value)";
}

template <class A, class B> bool equal(const A& a, const B& b) {
  if constexpr (requires { a == b; }) return a == b;
  else return false;
}

inline std::string loose(std::string s) {
  if (!lenient) return s;
  std::string out;
  for (unsigned char c : s) if (!std::isspace(c) && c != ',' && c != '.' && c != '!') out += static_cast<char>(std::tolower(c));
  return out;
}

inline std::optional<std::string> cached;
inline std::string run(const std::string& input) {
  if (!::redline_user_main) { fail("Your program needs an int main()."); return ""; }
  std::istringstream in(input);
  std::ostringstream out;
  auto* oldIn = std::cin.rdbuf(in.rdbuf());
  auto* oldOut = std::cout.rdbuf(out.rdbuf());
  std::cin.clear();
  ::redline_user_main();
  std::cout.flush();
  std::cin.rdbuf(oldIn);
  std::cout.rdbuf(oldOut);
  std::cin.clear();
  return out.str();
}
inline const std::string& output() { if (!cached) cached = run(stdinText); return *cached; }
inline std::vector<std::string> lines(const std::string& text) {
  std::vector<std::string> out;
  std::istringstream in(text);
  for (std::string line; std::getline(in, line);) {
    while (!line.empty() && (line.back() == ' ' || line.back() == '\\r')) line.pop_back();
    out.push_back(line);
  }
  while (!out.empty() && out.back().empty()) out.pop_back();
  return out;
}
inline bool printed(const std::string& text) { return loose(output()).find(loose(text)) != std::string::npos; }
inline int occurrences(const std::string& haystack, const std::string& needle) {
  int c = 0;
  for (size_t at = haystack.find(needle); !needle.empty() && at != std::string::npos; at = haystack.find(needle, at + needle.size())) c++;
  return c;
}
inline int count(const std::string& haystack, const std::string& needle) {
  std::string h = loose(haystack), n = loose(needle);
  if (n.empty()) return 0;
  int c = 0;
  for (size_t at = h.find(n); at != std::string::npos; at = h.find(n, at + n.size())) c++;
  return c;
}
}  // namespace redline

#define RL_CAT2(a, b) a##b
#define RL_CAT(a, b) RL_CAT2(a, b)
#define TEST(name) static void RL_CAT(rl_test_, __LINE__)(); static redline::Reg RL_CAT(rl_reg_, __LINE__)(name, RL_CAT(rl_test_, __LINE__)); static void RL_CAT(rl_test_, __LINE__)()
#define EXPECT(cond, message) do { if (!(cond)) { redline::fail(message); return; } } while (0)
#define EQ(actual, ...) do { const auto rl_a = (actual); const auto rl_e = (__VA_ARGS__); if (!redline::equal(rl_a, rl_e)) { redline::fail("Expected " + redline::show(rl_e) + " but got " + redline::show(rl_a) + "."); return; } } while (0)
#define EQ_MSG(label, actual, ...) do { const auto rl_a = (actual); const auto rl_e = (__VA_ARGS__); if (!redline::equal(rl_a, rl_e)) { redline::fail(std::string(label) + ": expected " + redline::show(rl_e) + " but got " + redline::show(rl_a) + "."); return; } } while (0)
#define NEAR(actual, expected) do { const double rl_a = (actual), rl_e = (expected); if (std::fabs(rl_a - rl_e) > 1e-6) { redline::fail("Expected about " + redline::show(rl_e) + " but got " + redline::show(rl_a) + "."); return; } } while (0)
#define OUTPUT() redline::output()
#define LINES() redline::lines(redline::output())
#define PRINTED(text) redline::printed(text)
#define RUN(input) redline::run(input)
#define SOURCE redline::source
#define RAW_SOURCE redline::rawSource
#define HAS(text) (redline::source.find(text) != std::string::npos)

#line 1 "tests"
${opts.testCode}
#line 1 "redline"
int main() {
  for (const auto& t : redline::registry()) redline::emit(std::string("LIST|") + t.name);
  if (::redline_user_main) {
    const std::string& out = redline::output();
    std::fflush(stdout);
    std::fwrite(out.data(), 1, out.size(), stdout);
    std::fflush(stdout);
  }
  for (const auto& t : redline::registry()) {
    redline::failed = false;
    redline::failure.clear();
    redline::emit(std::string("START|") + t.name);
    t.fn();
    redline::emit(std::string(redline::failed ? "FAIL|" : "PASS|") + t.name + "|" + redline::escape(redline::failure));
  }
  return 0;
}
`;
}

function rawLiteral(text: string): string {
  let delim = "RL";
  while (text.includes(`)${delim}"`)) delim += "X";
  return `R"${delim}(${text})${delim}"`;
}
