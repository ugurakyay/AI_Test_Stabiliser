module.exports = {
  meta: {
    type: "suggestion",
    docs: { description: "Disallow brittle CSS selectors in Playwright locators" },
    messages: {
      brittleSelector:
        'Brittle selector "{{selector}}". Use getByRole, getByTestId, or getByLabel instead.'
    }
  },
  create(context) {
    return {
      CallExpression(node) {
        // page.locator("...") calls with a literal string argument
        if (
          node.callee.type === "MemberExpression" &&
          node.callee.property.name === "locator" &&
          node.arguments[0]?.type === "Literal"
        ) {
          const selector = node.arguments[0].value;
          if (typeof selector !== "string") {
            return;
          }

          if (isBrittle(selector)) {
            context.report({
              node,
              messageId: "brittleSelector",
              data: { selector }
            });
          }
        }
      }
    };
  }
};

function isBrittle(selector) {
  const brittlePatterns = [
    /nth-child/,
    /nth-of-type/,
    /^div\s*>/,
    /^span\s*>/,
    />\s*(div|span|ul|li|p)\b/,
    /\[id\^=/, // id starts-with
    /\[class\^=/
  ]; // class starts-with

  return brittlePatterns.some((p) => p.test(selector));
}

