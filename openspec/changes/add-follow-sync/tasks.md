# Tasks

## 1. Decide

- [ ] 1.1 Change detection: Notifications 2.0 or polling, and the interval
- [ ] 1.2 What happens to local versions the owner deleted

## 2. Hub

- [ ] 2.1 Job that finds new base versions per owner and published package
- [ ] 2.2 Create missing local versions in following, still-subscribed tenants with their service user; update `lastSync`
- [ ] 2.3 Unit tests for the version diff and the subscription check

## 3. Verify and document

- [ ] 3.1 End to end: owner adds a version, a following tenant gets it, a pinned one doesn't
- [ ] 3.2 README status; archive the change
