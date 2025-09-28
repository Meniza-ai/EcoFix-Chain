;; reward-distributor.clar

(define-constant ERR-NOT-AUTHORIZED u600)
(define-constant ERR-NOT-RESOLVED u601)
(define-constant ERR-ALREADY_CLAIMED u602)
(define-constant ERR-INSUFFICIENT-BALANCE u603)
(define-constant ERR-LOCK-PERIOD-NOT-EXPIRED u604)
(define-constant ERR-INVALID-AMOUNT u605)
(define-constant ERR-INVALID-LOCK-PERIOD u606)
(define-constant ERR-INVALID-COMPLAINT-ID u607)
(define-constant ERR-REWARD-POOL-EMPTY u608)
(define-constant ERR-INVALID-REWARD-BASE u609)
(define-constant ERR-INVALID-SCALE-FACTOR u610)
(define-constant ERR-INVALID-ADMIN u611)
(define-constant ERR-UPDATE-NOT-ALLOWED u612)
(define-constant ERR-INVALID-TIMESTAMP u613)
(define-constant ERR-INVALID-ECO-SCORE u614)
(define-constant ERR-INVALID-REWARD-TIER u615)
(define-constant ERR-MAX-STAKES-EXCEEDED u616)
(define-constant ERR-INVALID-GOVERNANCE-THRESHOLD u617)
(define-constant ERR-VOTING-NOT-ACTIVE u618)
(define-constant ERR-ALREADY-VOTED u619)
(define-constant ERR-PROPOSAL-NOT-FOUND u620)

(define-data-var reward-base uint u100)
(define-data-var scale-factor uint u100)
(define-data-var admin-principal principal tx-sender)
(define-data-var reward-pool uint u1000000)
(define-data-var max-stakes uint u1000)
(define-data-var governance-threshold uint u50)
(define-data-var next-proposal-id uint u0)

(define-map claims { complaint-id: uint } bool)
(define-map stakes { account: principal } { amount: uint, locked-until: uint, tier: uint })
(define-map proposals uint { description: (string-utf8 256), votes-for: uint, votes-against: uint, active: bool, timestamp: uint })
(define-map votes { proposal-id: uint, voter: principal } bool)

(define-read-only (get-reward-base)
  (var-get reward-base)
)

(define-read-only (get-scale-factor)
  (var-get scale-factor)
)

(define-read-only (get-admin-principal)
  (var-get admin-principal)
)

(define-read-only (get-reward-pool)
  (var-get reward-pool)
)

(define-read-only (get-stake (account principal))
  (map-get? stakes { account: account })
)

(define-read-only (get-claim-status (complaint-id uint))
  (default-to false (map-get? claims { complaint-id: complaint-id }))
)

(define-read-only (get-proposal (proposal-id uint))
  (map-get? proposals proposal-id)
)

(define-read-only (has-voted (proposal-id uint) (voter principal))
  (default-to false (map-get? votes { proposal-id: proposal-id, voter: voter }))
)

(define-private (validate-amount (amount uint))
  (if (> amount u0)
    (ok true)
    (err ERR-INVALID-AMOUNT)
  )
)

(define-private (validate-lock-period (period uint))
  (if (and (>= period u1) (<= period u365))
    (ok true)
    (err ERR-INVALID-LOCK-PERIOD)
  )
)

(define-private (validate-complaint-id (id uint))
  (if (> id u0)
    (ok true)
    (err ERR-INVALID-COMPLAINT-ID)
  )
)

(define-private (validate-eco-score (score uint))
  (if (and (>= score u0) (<= score u100))
    (ok true)
    (err ERR-INVALID-ECO-SCORE)
  )
)

(define-private (validate-reward-tier (tier uint))
  (if (and (>= tier u1) (<= tier u5))
    (ok true)
    (err ERR-INVALID-REWARD-TIER)
  )
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP)
  )
)

(define-private (validate-admin (caller principal))
  (if (is-eq caller (var-get admin-principal))
    (ok true)
    (err ERR-INVALID-ADMIN)
  )
)

(define-private (calculate-reward (eco-score uint))
  (let
    (
      (base (var-get reward-base))
      (scale (var-get scale-factor))
      (reward (* base (/ (* eco-score scale) u10000)))
    )
    (if (> reward u0)
      reward
      u1
    )
  )
)

(define-private (determine-tier (amount uint))
  (if (>= amount u10000)
    u5
    (if (>= amount u5000)
      u4
      (if (>= amount u1000)
        u3
        (if (>= amount u500)
          u2
          u1
        )
      )
    )
  )
)

(define-public (set-reward-base (new-base uint))
  (begin
    (try! (validate-admin tx-sender))
    (asserts! (> new-base u0) (err ERR-INVALID-REWARD-BASE))
    (var-set reward-base new-base)
    (ok true)
  )
)

(define-public (set-scale-factor (new-factor uint))
  (begin
    (try! (validate-admin tx-sender))
    (asserts! (> new-factor u0) (err ERR-INVALID-SCALE-FACTOR))
    (var-set scale-factor new-factor)
    (ok true)
  )
)

(define-public (fund-reward-pool (amount uint))
  (begin
    (try! (validate-amount amount))
    (try! (contract-call? .ecofix-token transfer amount tx-sender (as-contract tx-sender)))
    (var-set reward-pool (+ (var-get reward-pool) amount))
    (ok true)
  )
)

(define-public (set-max-stakes (new-max uint))
  (begin
    (try! (validate-admin tx-sender))
    (asserts! (> new-max u0) (err ERR-MAX-STAKES-EXCEEDED))
    (var-set max-stakes new-max)
    (ok true)
  )
)

(define-public (create-proposal (description (string-utf8 256)))
  (let
    (
      (proposal-id (var-get next-proposal-id))
    )
    (try! (validate-admin tx-sender))
    (map-set proposals proposal-id
      {
        description: description,
        votes-for: u0,
        votes-against: u0,
        active: true,
        timestamp: block-height
      }
    )
    (var-set next-proposal-id (+ proposal-id u1))
    (ok proposal-id)
  )
)

(define-public (vote-on-proposal (proposal-id uint) (vote-for bool))
  (let
    (
      (proposal (unwrap! (map-get? proposals proposal-id) (err ERR-PROPOSAL-NOT-FOUND)))
      (stake (unwrap! (map-get? stakes { account: tx-sender }) (err ERR-INSUFFICIENT-BALANCE)))
    )
    (asserts! (get active proposal) (err ERR-VOTING-NOT-ACTIVE))
    (asserts! (not (default-to false (map-get? votes { proposal-id: proposal-id, voter: tx-sender }))) (err ERR-ALREADY-VOTED))
    (map-set votes { proposal-id: proposal-id, voter: tx-sender } true)
    (if vote-for
      (map-set proposals proposal-id (merge proposal { votes-for: (+ (get votes-for proposal) (get amount stake)) }))
      (map-set proposals proposal-id (merge proposal { votes-against: (+ (get votes-against proposal) (get amount stake)) }))
    )
    (ok true)
  )
)

(define-public (end-proposal (proposal-id uint))
  (let
    (
      (proposal (unwrap! (map-get? proposals proposal-id) (err ERR-PROPOSAL-NOT-FOUND)))
    )
    (try! (validate-admin tx-sender))
    (asserts! (get active proposal) (err ERR-VOTING-NOT-ACTIVE))
    (map-set proposals proposal-id (merge proposal { active: false }))
    (ok (> (get votes-for proposal) (get votes-against proposal)))
  )
)

(define-public (claim-reward (complaint-id uint))
  (let
    (
      (report (unwrap! (contract-call? .sustainability-report get-report complaint-id) (err ERR-NOT-RESOLVED)))
      (resolved (contract-call? .resolution-verifier is-resolved complaint-id))
      (claimed (get-claim-status complaint-id))
      (owner (get owner (unwrap! (contract-call? .complaint-registry get-complaint complaint-id) (err ERR-NOT-RESOLVED))))
      (eco-score (get eco-score report))
      (reward-amount (calculate-reward eco-score))
      (caller tx-sender)
    )
    (try! (validate-complaint-id complaint-id))
    (try! (validate-eco-score eco-score))
    (asserts! (is-eq caller owner) (err ERR-NOT-AUTHORIZED))
    (asserts! resolved (err ERR-NOT-RESOLVED))
    (asserts! (not claimed) (err ERR-ALREADY_CLAIMED))
    (asserts! (>= (var-get reward-pool) reward-amount) (err ERR-REWARD-POOL-EMPTY))
    (try! (as-contract (contract-call? .ecofix-token transfer reward-amount tx-sender caller)))
    (var-set reward-pool (- (var-get reward-pool) reward-amount))
    (map-set claims { complaint-id: complaint-id } true)
    (print { event: "reward_claimed", id: complaint-id, amount: reward-amount })
    (ok reward-amount)
  )
)

(define-public (stake (amount uint) (lock-period uint))
  (let
    (
      (caller tx-sender)
      (balance (contract-call? .ecofix-token get-balance caller))
      (tier (determine-tier amount))
      (current-stake (default-to { amount: u0, locked-until: u0, tier: u0 } (map-get? stakes { account: caller })))
    )
    (try! (validate-amount amount))
    (try! (validate-lock-period lock-period))
    (try! (validate-reward-tier tier))
    (asserts! (>= balance amount) (err ERR-INSUFFICIENT-BALANCE))
    (try! (contract-call? .ecofix-token transfer amount caller (as-contract tx-sender)))
    (map-set stakes { account: caller }
      {
        amount: (+ (get amount current-stake) amount),
        locked-until: (+ block-height lock-period),
        tier: tier
      }
    )
    (ok true)
  )
)

(define-public (unstake)
  (let
    (
      (caller tx-sender)
      (stake (unwrap! (map-get? stakes { account: caller }) (err ERR-INSUFFICIENT-BALANCE)))
      (locked-until (get locked-until stake))
    )
    (asserts! (>= block-height locked-until) (err ERR-LOCK-PERIOD-NOT-EXPIRED))
    (try! (as-contract (contract-call? .ecofix-token transfer (get amount stake) tx-sender caller)))
    (map-delete stakes { account: caller })
    (ok true)
  )
)