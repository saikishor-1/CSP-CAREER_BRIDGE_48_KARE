export const predefinedRoadmaps = {
  "SQL": [
    {
      id: "mod1",
      title: "SQL Fundamentals",
      description: "Master basic querying, filtering, and sorting data.",
      difficulty: "Beginner",
      topics: ["SELECT", "WHERE", "DISTINCT", "ORDER BY", "LIMIT"]
    },
    {
      id: "mod2",
      title: "Data Aggregation",
      description: "Learn to group data and calculate aggregate metrics.",
      difficulty: "Intermediate",
      topics: ["COUNT", "SUM", "AVG", "GROUP BY", "HAVING"]
    },
    {
      id: "mod3",
      title: "Joins & Relations",
      description: "Combine data from multiple tables seamlessly.",
      difficulty: "Intermediate",
      topics: ["INNER JOIN", "LEFT JOIN", "RIGHT JOIN", "Multi-table queries"]
    },
    {
      id: "mod4",
      title: "Advanced SQL",
      description: "Write complex queries using advanced techniques.",
      difficulty: "Advanced",
      topics: ["Subqueries", "CTEs (Common Table Expressions)", "Window Functions", "CASE statements"]
    }
  ],
  "Python": [
    {
      id: "mod1",
      title: "Python Basics",
      description: "Variables, data types, and basic operators.",
      difficulty: "Beginner",
      topics: ["Syntax", "Variables", "Strings", "Numbers", "Booleans"]
    },
    {
      id: "mod2",
      title: "Control Flow & Structures",
      description: "Master loops, conditionals, and core data structures.",
      difficulty: "Beginner",
      topics: ["If/Else", "For & While Loops", "Lists", "Dictionaries", "Sets"]
    },
    {
      id: "mod3",
      title: "Functions & Modules",
      description: "Write reusable code and organize your applications.",
      difficulty: "Intermediate",
      topics: ["Function Definitions", "Lambda Functions", "Imports", "Error Handling"]
    },
    {
      id: "mod4",
      title: "Advanced Python (OOP)",
      description: "Object-oriented programming and advanced patterns.",
      difficulty: "Advanced",
      topics: ["Classes & Objects", "Inheritance", "Decorators", "Generators"]
    }
  ],
  "JavaScript": [
    {
      id: "mod1",
      title: "JS Fundamentals",
      description: "Variables, scope, and basic data types.",
      difficulty: "Beginner",
      topics: ["let, const, var", "Data Types", "Operators", "Template Literals"]
    },
    {
      id: "mod2",
      title: "DOM Manipulation",
      description: "Interact with HTML and handle events.",
      difficulty: "Intermediate",
      topics: ["Selectors", "Event Listeners", "Creating Elements", "Classes & Styles"]
    },
    {
      id: "mod3",
      title: "Asynchronous JS",
      description: "Master modern async programming.",
      difficulty: "Intermediate",
      topics: ["Callbacks", "Promises", "Async/Await", "Fetch API"]
    },
    {
      id: "mod4",
      title: "Advanced Concepts",
      description: "Deep dive into JS internals and modern features.",
      difficulty: "Advanced",
      topics: ["Closures", "Prototypal Inheritance", "ES6+ Features", "Modules"]
    }
  ],
  "HTML": [
    {
      id: "mod1",
      title: "HTML Basics",
      description: "Document structure and fundamental tags.",
      difficulty: "Beginner",
      topics: ["Elements & Tags", "Attributes", "Headings & Paragraphs", "Links"]
    },
    {
      id: "mod2",
      title: "Forms & Inputs",
      description: "Collect user data effectively.",
      difficulty: "Beginner",
      topics: ["Form Element", "Input Types", "Labels", "Validations"]
    },
    {
      id: "mod3",
      title: "Semantic HTML",
      description: "Write accessible and SEO-friendly code.",
      difficulty: "Intermediate",
      topics: ["Header, Nav, Footer", "Article & Section", "Accessibility (a11y)"]
    }
  ],
  "CSS": [
    {
      id: "mod1",
      title: "CSS Fundamentals",
      description: "Selectors, colors, and basic typography.",
      difficulty: "Beginner",
      topics: ["Classes & IDs", "Colors", "Fonts", "The Box Model"]
    },
    {
      id: "mod2",
      title: "Layouts (Flexbox & Grid)",
      description: "Build modern, responsive web layouts.",
      difficulty: "Intermediate",
      topics: ["Display properties", "Flexbox container", "CSS Grid", "Responsive Design"]
    },
    {
      id: "mod3",
      title: "Advanced Styling",
      description: "Animations, transitions, and modern CSS.",
      difficulty: "Advanced",
      topics: ["Transitions", "Keyframe Animations", "Variables (Custom Properties)", "Media Queries"]
    }
  ],
  "React": [
    {
      id: "mod1",
      title: "React Basics",
      description: "Components, Props, and JSX.",
      difficulty: "Beginner",
      topics: ["Functional Components", "JSX Syntax", "Passing Props", "Rendering Lists"]
    },
    {
      id: "mod2",
      title: "State & Hooks",
      description: "Manage component state and side effects.",
      difficulty: "Intermediate",
      topics: ["useState", "useEffect", "Handling Events", "Forms in React"]
    },
    {
      id: "mod3",
      title: "Advanced State Management",
      description: "Complex state and routing.",
      difficulty: "Advanced",
      topics: ["useContext", "useReducer", "Custom Hooks", "React Router"]
    }
  ],
  "Java": [
    {
      id: "mod1",
      title: "Java Basics",
      description: "Syntax, data types, and basic structure.",
      difficulty: "Beginner",
      topics: ["JVM overview", "Variables & Types", "Operators", "Control Flow"]
    },
    {
      id: "mod2",
      title: "Object-Oriented Programming",
      description: "Master OOP principles in Java.",
      difficulty: "Intermediate",
      topics: ["Classes & Objects", "Inheritance", "Polymorphism", "Interfaces"]
    },
    {
      id: "mod3",
      title: "Data Structures & Collections",
      description: "Effectively store and manipulate data.",
      difficulty: "Advanced",
      topics: ["Lists", "Maps", "Sets", "Streams API"]
    }
  ],
  "Node.js": [
    {
      id: "mod1",
      title: "Node Fundamentals",
      description: "Core modules and the event loop.",
      difficulty: "Beginner",
      topics: ["V8 Engine", "Global Objects", "File System (fs)", "Path module"]
    },
    {
      id: "mod2",
      title: "Building APIs (Express)",
      description: "Create robust web servers and REST APIs.",
      difficulty: "Intermediate",
      topics: ["Express.js basics", "Routing", "Middleware", "Handling JSON"]
    },
    {
      id: "mod3",
      title: "Database Integration",
      description: "Connect your backend to persistent storage.",
      difficulty: "Advanced",
      topics: ["MongoDB / Mongoose", "SQL integration", "Authentication", "Security best practices"]
    }
  ]
};

// Generic generator for skills not explicitly mapped
export function getRoadmapForSkill(skillName) {
  // Try exact match or case-insensitive match
  const exact = predefinedRoadmaps[skillName];
  if (exact) return exact;

  const key = Object.keys(predefinedRoadmaps).find(k => k.toLowerCase() === skillName.toLowerCase());
  if (key) return predefinedRoadmaps[key];

  // Fallback generic roadmap
  return [
    {
      id: "mod1",
      title: `${skillName} Fundamentals`,
      description: `Learn the basic concepts, syntax, and foundational knowledge of ${skillName}.`,
      difficulty: "Beginner",
      topics: ["Core Concepts", "Basic Implementation", "Best Practices", "Common Use Cases"]
    },
    {
      id: "mod2",
      title: `Intermediate ${skillName}`,
      description: `Move beyond the basics and tackle real-world problems.`,
      difficulty: "Intermediate",
      topics: ["Advanced Configuration", "Integration Techniques", "Optimization", "Troubleshooting"]
    },
    {
      id: "mod3",
      title: `Advanced ${skillName} Concepts`,
      description: `Master complex architectural patterns and high-level strategies.`,
      difficulty: "Advanced",
      topics: ["Architecture Design", "Performance Tuning", "Security Considerations", "Expert Patterns"]
    }
  ];
}
