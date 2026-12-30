/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/overflow.json`.
 */
export type Overflow = {
  "address": "FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa",
  "metadata": {
    "name": "overflow",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Ranked-choice presale routing: refunds from oversubscribed raises roll into the next raise"
  },
  "instructions": [
    {
      "name": "claim",
      "docs": [
        "Send the bought tokens straight to the owner. Anyone may call this."
      ],
      "discriminator": [
        62,
        198,
        214,
        193,
        213,
        159,
        108,
        210
      ],
      "accounts": [
        {
          "name": "route"
        },
        {
          "name": "baseMint"
        },
        {
          "name": "ownerBase",
          "docs": [
            "The bought tokens can only go to the route owner's own token account."
          ],
          "writable": true
        },
        {
          "name": "presale",
          "writable": true
        },
        {
          "name": "presaleBaseVault",
          "writable": true
        },
        {
          "name": "presaleAuthority"
        },
        {
          "name": "escrow",
          "writable": true
        },
        {
          "name": "eventAuthority"
        },
        {
          "name": "presaleProgram"
        },
        {
          "name": "memoProgram"
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": [
        {
          "name": "leg",
          "type": "u8"
        }
      ]
    },
    {
      "name": "enterLeg",
      "docs": [
        "Put the route's balance into its current raise. Anyone may call this."
      ],
      "discriminator": [
        41,
        195,
        32,
        11,
        233,
        83,
        150,
        80
      ],
      "accounts": [
        {
          "name": "cranker",
          "docs": [
            "Pays rent for the presale escrow. Can be anyone."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "route",
          "writable": true
        },
        {
          "name": "routeVault",
          "writable": true
        },
        {
          "name": "quoteMint"
        },
        {
          "name": "presale",
          "writable": true
        },
        {
          "name": "presaleQuoteVault",
          "writable": true
        },
        {
          "name": "escrow",
          "writable": true
        },
        {
          "name": "eventAuthority"
        },
        {
          "name": "presaleProgram"
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "systemProgram"
        }
      ],
      "args": []
    },
    {
      "name": "openRoute",
      "docs": [
        "Create a route and fund it. The ranked presales are passed as remaining",
        "accounts, best choice first."
      ],
      "discriminator": [
        243,
        201,
        234,
        188,
        74,
        81,
        36,
        71
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "route",
          "writable": true
        },
        {
          "name": "quoteMint"
        },
        {
          "name": "routeVault",
          "writable": true
        },
        {
          "name": "ownerQuote",
          "writable": true
        },
        {
          "name": "tokenProgram"
        },
        {
          "name": "associatedTokenProgram"
        },
        {
          "name": "systemProgram"
        }
      ],
      "args": [
        {
          "name": "routeId",
          "type": "u64"
        },
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "roll",
      "docs": [
        "Close out the current raise and collect its refund. Anyone may call",
        "this. Pair it with `enter_leg` in one transaction for an instant roll."
      ],
      "discriminator": [
        143,
        143,
        93,
        91,
        13,
        254,
        64,
        93
      ],
      "accounts": [
        {
          "name": "route",
          "writable": true
        },
        {
          "name": "routeVault",
          "writable": true
        },
        {
          "name": "quoteMint"
        },
        {
          "name": "presale",
          "writable": true
        },
        {
          "name": "presaleQuoteVault",
          "writable": true
        },
        {
          "name": "presaleAuthority"
        },
        {
          "name": "escrow",
          "writable": true
        },
        {
          "name": "eventAuthority"
        },
        {
          "name": "presaleProgram"
        },
        {
          "name": "memoProgram"
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": []
    },
    {
      "name": "skipLeg",
      "docs": [
        "Move past a raise that can no longer be entered: it ended before the",
        "money arrived, or the balance is below its minimum. Anyone may call."
      ],
      "discriminator": [
        198,
        38,
        4,
        194,
        60,
        202,
        78,
        147
      ],
      "accounts": [
        {
          "name": "route",
          "writable": true
        },
        {
          "name": "routeVault"
        },
        {
          "name": "presale"
        }
      ],
      "args": []
    },
    {
      "name": "stop",
      "docs": [
        "Owner-only exit. Pulls a live deposit back out if the current raise is",
        "still open, then returns every unspent quote token to the owner."
      ],
      "discriminator": [
        42,
        133,
        32,
        60,
        171,
        253,
        184,
        155
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true
        },
        {
          "name": "ownerQuote",
          "writable": true
        },
        {
          "name": "refund",
          "accounts": [
            {
              "name": "route",
              "writable": true
            },
            {
              "name": "routeVault",
              "writable": true
            },
            {
              "name": "quoteMint"
            },
            {
              "name": "presale",
              "writable": true
            },
            {
              "name": "presaleQuoteVault",
              "writable": true
            },
            {
              "name": "presaleAuthority"
            },
            {
              "name": "escrow",
              "writable": true
            },
            {
              "name": "eventAuthority"
            },
            {
              "name": "presaleProgram"
            },
            {
              "name": "memoProgram"
            },
            {
              "name": "tokenProgram"
            }
          ]
        }
      ],
      "args": []
    },
    {
      "name": "sweep",
      "docs": [
        "Once every raise is done, return leftovers to the owner. Anyone may call."
      ],
      "discriminator": [
        40,
        23,
        234,
        175,
        14,
        61,
        154,
        177
      ],
      "accounts": [
        {
          "name": "route"
        },
        {
          "name": "routeVault",
          "writable": true
        },
        {
          "name": "ownerQuote",
          "writable": true
        },
        {
          "name": "tokenProgram"
        }
      ],
      "args": []
    }
  ],
  "accounts": [
    {
      "name": "route",
      "discriminator": [
        80,
        179,
        58,
        115,
        52,
        19,
        146,
        134
      ]
    }
  ],
  "events": [
    {
      "name": "legEntered",
      "discriminator": [
        65,
        227,
        74,
        176,
        98,
        169,
        48,
        153
      ]
    },
    {
      "name": "legRolled",
      "discriminator": [
        117,
        26,
        42,
        158,
        105,
        134,
        225,
        95
      ]
    },
    {
      "name": "legSkipped",
      "discriminator": [
        205,
        118,
        165,
        197,
        115,
        69,
        4,
        208
      ]
    },
    {
      "name": "routeOpened",
      "discriminator": [
        115,
        197,
        85,
        232,
        19,
        33,
        206,
        157
      ]
    },
    {
      "name": "swept",
      "discriminator": [
        254,
        138,
        9,
        198,
        192,
        61,
        165,
        135
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "notAPresale",
      "msg": "Account is not a Meteora presale"
    },
    {
      "code": 6001,
      "name": "notAnEscrow",
      "msg": "Account is not this route's presale escrow"
    },
    {
      "code": 6002,
      "name": "quoteMintMismatch",
      "msg": "Every raise in a route must use the same quote token"
    },
    {
      "code": 6003,
      "name": "notProRata",
      "msg": "Only pro rata presales can be routed"
    },
    {
      "code": 6004,
      "name": "notPermissionless",
      "msg": "Only permissionless presales can be routed"
    },
    {
      "code": 6005,
      "name": "unsupportedTokenProgram",
      "msg": "Only SPL Token mints are supported"
    },
    {
      "code": 6006,
      "name": "depositFeeUnsupported",
      "msg": "Presales with a deposit fee are not supported yet"
    },
    {
      "code": 6007,
      "name": "badLegCount",
      "msg": "A route needs between 1 and 3 raises"
    },
    {
      "code": 6008,
      "name": "legsNotStaggered",
      "msg": "Each raise must end after the one ranked before it"
    },
    {
      "code": 6009,
      "name": "presaleEnded",
      "msg": "That raise has already ended"
    },
    {
      "code": 6010,
      "name": "presaleNotOpen",
      "msg": "That raise is not open for deposits"
    },
    {
      "code": 6011,
      "name": "presaleStillOpen",
      "msg": "That raise has not ended yet"
    },
    {
      "code": 6012,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6013,
      "name": "wrongPresale",
      "msg": "Presale account does not match the route's current raise"
    },
    {
      "code": 6014,
      "name": "wrongLegStatus",
      "msg": "The current raise is not in the right state for this action"
    },
    {
      "code": 6015,
      "name": "routeStopped",
      "msg": "This route has been stopped by its owner"
    },
    {
      "code": 6016,
      "name": "routeNotFinished",
      "msg": "This route still has raises to go through"
    },
    {
      "code": 6017,
      "name": "legStillEnterable",
      "msg": "This raise can still be entered, so it cannot be skipped"
    },
    {
      "code": 6018,
      "name": "rollFirst",
      "msg": "The raise has ended: roll the refund first, then stop"
    },
    {
      "code": 6019,
      "name": "outsideBuyerLimits",
      "msg": "Balance is outside this raise's per-buyer limits"
    },
    {
      "code": 6020,
      "name": "duplicateAccount",
      "msg": "The same account was passed twice, and one of the two is written to"
    }
  ],
  "types": [
    {
      "name": "leg",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "presale",
            "type": "pubkey"
          },
          {
            "name": "deposited",
            "docs": [
              "Quote tokens sent into this raise."
            ],
            "type": "u64"
          },
          {
            "name": "refunded",
            "docs": [
              "Quote tokens that came back."
            ],
            "type": "u64"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "legStatus"
              }
            }
          }
        ]
      }
    },
    {
      "name": "legEntered",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "route",
            "type": "pubkey"
          },
          {
            "name": "leg",
            "type": "u8"
          },
          {
            "name": "presale",
            "type": "pubkey"
          },
          {
            "name": "deposited",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "legRolled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "route",
            "type": "pubkey"
          },
          {
            "name": "leg",
            "type": "u8"
          },
          {
            "name": "presale",
            "type": "pubkey"
          },
          {
            "name": "refunded",
            "type": "u64"
          },
          {
            "name": "failed",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "legSkipped",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "route",
            "type": "pubkey"
          },
          {
            "name": "leg",
            "type": "u8"
          },
          {
            "name": "presale",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "legStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "pending"
          },
          {
            "name": "active"
          },
          {
            "name": "settled"
          },
          {
            "name": "failed"
          },
          {
            "name": "skipped"
          },
          {
            "name": "withdrawn"
          }
        ]
      }
    },
    {
      "name": "route",
      "docs": [
        "One backer's ranked list of raises, plus the money moving through it.",
        "",
        "The Route PDA itself owns the presale escrows and the quote-token vault, so",
        "the program can collect refunds without the backer being online. Funds can",
        "only ever go to (a) the raises the owner ranked or (b) the owner."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "quoteMint",
            "type": "pubkey"
          },
          {
            "name": "id",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "legCount",
            "type": "u8"
          },
          {
            "name": "current",
            "docs": [
              "Index of the leg being worked on. Equals `leg_count` when finished."
            ],
            "type": "u8"
          },
          {
            "name": "stopped",
            "type": "bool"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "initialDeposit",
            "type": "u64"
          },
          {
            "name": "legs",
            "type": {
              "array": [
                {
                  "defined": {
                    "name": "leg"
                  }
                },
                3
              ]
            }
          }
        ]
      }
    },
    {
      "name": "routeOpened",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "route",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "legCount",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "swept",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "route",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    }
  ]
};
