// A real OpenCode 2.6.6 session, cut down to what the panel reads.
import type { Message } from '../../opencode/adapter'

export const MESSAGES: readonly Message[] = [
  {
    "id": "msg_2a3c2e9f5001gNd0bLbhjo85Uu",
    "type": "user",
    "time": {
      "created": 1798043790399
    }
  },
  {
    "id": "msg_2a3c2ec74001iY7mlK8LIOk00w",
    "type": "assistant",
    "time": {
      "created": 1798043790465,
      "completed": 1798043795138
    },
    "model": {
      "id": "deepseek-v4.1-flash-free",
      "providerID": "opencode"
    },
    "tokens": {
      "output": 80,
      "reasoning": 9
    },
    "content": [
      {
        "type": "tool",
        "id": "call_16ab1af8506e4520b0001a56",
        "name": "shell",
        "time": {
          "created": 1798043794690,
          "ran": 1798043794989
        },
        "state": {
          "status": "completed",
          "input": {
            "command": "ls -la && git status --short && git log --oneline -5"
          }
        }
      },
      {
        "type": "tool",
        "id": "call_f544d09fb310471aa9f5c81d",
        "name": "glob",
        "time": {
          "created": 1798043794894,
          "ran": 1798043794994
        },
        "state": {
          "status": "completed",
          "input": {
            "pattern": "**/*"
          }
        }
      }
    ]
  },
  {
    "id": "msg_2a3c2fedf001Jigjopnd6ftc0O",
    "type": "assistant",
    "time": {
      "created": 1798043795180,
      "completed": 1798043798306
    },
    "model": {
      "id": "deepseek-v4.1-flash-free",
      "providerID": "opencode"
    },
    "tokens": {
      "output": 218,
      "reasoning": 1
    },
    "content": [
      {
        "type": "tool",
        "id": "call_d963d7b29dc64cd88448b770",
        "name": "read",
        "time": {
          "created": 1798043797091,
          "ran": 1798043798275
        },
        "state": {
          "status": "completed",
          "input": {
            "path": "/work/demo/login.js"
          }
        }
      },
      {
        "type": "tool",
        "id": "call_1182a276ec54491da8c981a4",
        "name": "read",
        "time": {
          "created": 1798043797332,
          "ran": 1798043798278
        },
        "state": {
          "status": "completed",
          "input": {
            "path": "/work/demo/login.test.js"
          }
        }
      },
      {
        "type": "tool",
        "id": "call_e1c7f3eceb494bc0a98e9ab4",
        "name": "read",
        "time": {
          "created": 1798043797556,
          "ran": 1798043798279
        },
        "state": {
          "status": "completed",
          "input": {
            "path": "/work/demo/package.json"
          }
        }
      },
      {
        "type": "tool",
        "id": "call_933c49c8efa04fb4bcd21d45",
        "name": "read",
        "time": {
          "created": 1798043797761,
          "ran": 1798043798281
        },
        "state": {
          "status": "completed",
          "input": {
            "path": "/work/demo/MEMORY.md"
          }
        }
      }
    ]
  },
  {
    "id": "msg_2a3c30b35001dsm77a7ICYlIj1",
    "type": "assistant",
    "time": {
      "created": 1798043798330,
      "completed": 1798043802898
    },
    "model": {
      "id": "deepseek-v4.1-flash-free",
      "providerID": "opencode"
    },
    "tokens": {
      "output": 93,
      "reasoning": 72
    },
    "content": [
      {
        "type": "tool",
        "id": "call_24a66975df6442619765fcdc",
        "name": "shell",
        "time": {
          "created": 1798043801037,
          "ran": 1798043802578
        },
        "state": {
          "status": "completed",
          "input": {
            "command": "npm test 2>&1 | tail -40"
          }
        }
      },
      {
        "type": "tool",
        "id": "call_e03730a80b0b4cdda024ff0d",
        "name": "execute",
        "time": {
          "created": 1798043801042,
          "ran": 1798043802581
        },
        "state": {
          "status": "completed",
          "input": {
            "code": "const r = await tools.search({ query: \"todo list task list update todos\" }); return r"
          },
          "metadata": {
            "toolCalls": [
              {
                "tool": "search",
                "status": "completed",
                "input": {
                  "query": "todo list task list update todos"
                }
              }
            ]
          }
        }
      }
    ]
  },
  {
    "id": "msg_2a3c31d25001NeG8eT00TvX5sb",
    "type": "assistant",
    "time": {
      "created": 1798043802924,
      "completed": 1798043806053
    },
    "model": {
      "id": "deepseek-v4.1-flash-free",
      "providerID": "opencode"
    },
    "tokens": {
      "output": 69,
      "reasoning": 84
    },
    "content": [
      {
        "type": "tool",
        "id": "call_8fcfacf0361e4513a97c7167",
        "name": "execute",
        "time": {
          "created": 1798043805441,
          "ran": 1798043806039
        },
        "state": {
          "status": "completed",
          "input": {
            "code": "const r = await tools.search({ query: \"todowrite todo task management checklist\", limit: 20 }); return r.items.map(i=>i.path);"
          },
          "metadata": {
            "toolCalls": [
              {
                "tool": "search",
                "status": "completed",
                "input": {
                  "query": "todowrite todo task management checklist",
                  "limit": 20
                }
              }
            ]
          }
        }
      }
    ]
  },
  {
    "id": "msg_2a3c329720011TFpQo61fJwYpR",
    "type": "assistant",
    "time": {
      "created": 1798043806072,
      "completed": 1798043813132
    },
    "model": {
      "id": "deepseek-v4.1-flash-free",
      "providerID": "opencode"
    },
    "tokens": {
      "output": 308,
      "reasoning": 399
    },
    "content": [
      {
        "type": "tool",
        "id": "call_fb4008736a3a4dfbb8f4771f",
        "name": "shell",
        "time": {
          "created": 1798043811115,
          "ran": 1798043813034
        },
        "state": {
          "status": "completed",
          "input": {
            "command": "cat /home/me/Working-ly/agent-workflow/POLICY.md 2>/dev/null | head -50 || echo \"not found\""
          }
        }
      },
      {
        "type": "tool",
        "id": "call_1f9a97e470754dfe8812586d",
        "name": "subagent",
        "time": {
          "created": 1798043811582,
          "ran": 1798043813036
        },
        "state": {
          "status": "completed",
          "input": {
            "agent": "general",
            "description": "Fix login.js"
          },
          "metadata": {
            "sessionID": "ses_d5c3cbb4fffexptj4LOIYP0Ff5",
            "status": "running"
          }
        }
      }
    ]
  },
  {
    "id": "msg_2a3c3451c001iRwy26Bs8ErZoU",
    "type": "assistant",
    "time": {
      "created": 1798043813153,
      "completed": 1798043815982
    },
    "model": {
      "id": "deepseek-v4.1-flash-free",
      "providerID": "opencode"
    },
    "tokens": {
      "output": 97,
      "reasoning": 45
    },
    "content": [
      {
        "type": "text",
        "text": "**Todo**\n- [x] Find the cause — `login.js` throws when `users.find(...)` returns `undefined`, and it compares emails case-sensitively.\n- [ ] Fix the login code\n- [ ] Review the fix\n- [ ] Save the lesson\n\nI confirmed two failing tests (`unknown email does not crash` and `email ignores capital letters`) and launched a subagent to fix `login.js`. I’ll continue when it reports back."
      }
    ]
  },
  {
    "id": "msg_2a3c35035001EW33A5Qpq7R47j",
    "type": "idle",
    "time": {
      "created": 1798043815989
    },
    "outcome": "succeeded"
  },
  {
    "id": "msg_2a3c344c4001VFgUbONJXr6RDh",
    "type": "synthetic",
    "time": {
      "created": 1798043826975
    },
    "metadata": {
      "childID": "ses_d5c3cbb4fffexptj4LOIYP0Ff5"
    }
  },
  {
    "id": "msg_2a3c37b240013YWfwDDs0TfNrY",
    "type": "assistant",
    "time": {
      "created": 1798043826986,
      "completed": 1798043831206
    },
    "model": {
      "id": "deepseek-v4.1-flash-free",
      "providerID": "opencode"
    },
    "tokens": {
      "output": 65,
      "reasoning": 123
    },
    "content": [
      {
        "type": "text",
        "text": "**Todo**\n- [x] Find the cause\n- [x] Fix the login code\n- [ ] Review the fix\n- [ ] Save the lesson\n\nThe fix subagent updated `login.js` and all 4 tests pass. I’ve launched a separate review subagent to inspect the change."
      }
    ]
  },
  {
    "id": "msg_2a3c38bac001sFhpki016WEqXb",
    "type": "idle",
    "time": {
      "created": 1798043831212
    },
    "outcome": "succeeded"
  }
]
