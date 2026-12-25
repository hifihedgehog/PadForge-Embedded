#!/usr/bin/env python3
"""Runs the jobs of the workflows here with a stand-in for gh, so that what a
gate closes, locks, saves and deletes can be seen without GitHub.

    python3 .github/test_workflows.py [TEST ...]

It runs on Linux and needs bash, jq and python3-yaml. A job's
steps run in their order as GitHub runs them: their "if" and "env" are worked
out from an event, each script runs under bash -e, and a step that fails ends
the job. The stand-ins for gh, sleep, date and curl write down their calls. The
one for zstd gives back the file it is asked to unpack.
"""
import base64
import hashlib
import io
import itertools
import json
import os
import pathlib
import re
import shutil
import subprocess
import tarfile
import tempfile
import unittest

import yaml

HERE = pathlib.Path(__file__).resolve().parent
OUTSIDER = "somebody"
OWNER = "hifihedgehog"
REPO = OWNER + "/PadForge-Embedded"
MARKER = "<!-- padforge-new-discussion-pause -->"

# An answer is the first rule whose pattern is found in the call. "after" and
# "before" tie a rule to a call that was or was not made yet. Several pages
# are all given to --paginate alone. As gh does, a refused call prints the
# answer's body without the filter.
GH = r'''#!/usr/bin/env python3
import json, os, re, subprocess, sys
args = sys.argv[1:]
line = " ".join(args)
log = os.environ["STUB_LOG"]
past = [json.loads(l) for l in open(log)] if os.path.exists(log) else []
sent = sys.stdin.read() if "--input" in args else None
with open(log, "a") as f:
    f.write(json.dumps({"tool": "gh", "line": line, "args": args, "sent": sent}) + "\n")
made = lambda p: any(re.search(p, c["line"], re.S) for c in past)
for r in json.load(open(os.environ["STUB_RULES"])):
    if not re.search(r["call"], line, re.S) or ("after" in r and not made(r["after"])) or ("before" in r and made(r["before"])):
        continue
    if r.get("fails"):
        print('{"message": "%s"}' % r["fails"])
        sys.exit("gh: " + r["fails"])
    pages = r.get("pages", [r.get("gives")])
    if "--paginate" not in args:
        pages = pages[:1]
    if "--jq" not in args:
        print(*[p if isinstance(p, str) else json.dumps(p) for p in pages], sep="\n")
        sys.exit(0)
    for p in pages:
        done = subprocess.run(["jq", "-r", args[args.index("--jq") + 1]], input=json.dumps(p), text=True)
        if done.returncode:
            sys.exit(1)
    sys.exit(0)
'''
NOTED = '''#!/bin/bash
python3 - "$0" "$@" << 'X'
import json, os, sys
with open(os.environ["STUB_LOG"], "a") as f:
    f.write(json.dumps({"tool": os.path.basename(sys.argv[1]), "line": " ".join(sys.argv[2:])}) + "\\n")
X
'''
UNPACK = '#!/bin/sh\nfor f; do :; done\nexec cat "$f"\n'
# The clock stands at STUB_NOW. A date that is given is worked out from there.
DATE = '''#!/bin/bash
for a; do
    case "$a" in 'tomorrow 00:00') exec /bin/date -d "$(/bin/date -d "@$STUB_NOW" +%F) + 1 day" +%s ;; esac
done
case " $* " in *" -d "*) exec /bin/date "$@" ;; esac
exec /bin/date -d "@$STUB_NOW" "$@"
'''


def value(expression, context):
    """The value of a workflow expression, for the few forms used here."""
    def name(path):
        found = context
        for part in path.split("."):
            if part == "*":
                continue
            if isinstance(found, list):
                found = [f.get(part) for f in found]
            else:
                found = (found or {}).get(part)
        return found

    calls = {"name": name, "fromJSON": json.loads, "contains": lambda where, what: what in where}
    words = r"'[^']*'|&&|\|\||!=|==|!|[A-Za-z_][\w-]*(?:\.[\w*-]+)*|\s+|."
    known = {"&&": " and ", "||": " or ", "!": " not "}
    out = ""
    for w in re.findall(words, expression, re.S):
        if w in known:
            out += known[w]
        elif w.isspace():
            out += " "
        elif re.match(r"[A-Za-z_]", w) and w not in calls:
            out += "name(%r)" % w
        else:
            out += w
    return eval(out, {"__builtins__": {}}, calls)


def fill(text, context):
    def one(m):
        got = value(m.group(1).strip(), context)
        return "" if got is None else str(got).lower() if isinstance(got, bool) else str(got)
    return re.sub(r"\$\{\{(.*?)\}\}", one, str(text), flags=re.S)


class Job:
    """One run of a job. ran holds the names of its steps that ran, calls what
    the stand-ins were asked, left the files in its folder at the end, and ok
    whether every step ended well."""

    def __init__(self, workflow, job, event_name, event, rules=(), secrets=None, inputs=None, only=None, now=None, files=None, extra=None):
        flow = yaml.safe_load((HERE / "workflows" / workflow).read_text(encoding="utf-8"))
        self.box = pathlib.Path(tempfile.mkdtemp(prefix="workflow-"))
        self.ran, self.calls, self.ok, self.text = [], [], True, ""
        try:
            self._run(flow, flow["jobs"][job], event_name, event, list(rules), secrets, inputs, only, now, files or {}, extra or {})
        finally:
            shutil.rmtree(self.box)

    def _run(self, flow, job, event_name, event, rules, secrets, inputs, only, now, files, extra):
        box = self.box
        (box / "bin").mkdir()
        (box / "work").mkdir()
        for tool, text in {"gh": GH, "sleep": NOTED, "curl": NOTED, "df": NOTED, "zstd": UNPACK, **({"date": DATE} if now else {})}.items():
            (box / "bin" / tool).write_text(text)
            (box / "bin" / tool).chmod(0o755)
        for path, text in files.items():
            (box / path).parent.mkdir(parents=True, exist_ok=True)
            (box / path).write_bytes(text if isinstance(text, bytes) else text.encode())
        (box / "event.json").write_text(json.dumps(event))
        (box / "rules.json").write_text(json.dumps(rules))
        context = {
            "github": {"event_name": event_name, "event": event, "repository": REPO, "repository_owner": OWNER,
                       "token": "run", "sha": extra.get("sha", "c" * 40), "ref_name": extra.get("ref", "v7-dev"),
                       "ref": "refs/heads/" + extra.get("ref", "v7-dev")},
            "secrets": {"GITHUB_TOKEN": "run", "ISSUE_BOT_TOKEN": "bot", "SABBATH_PAT": "pat"} if secrets is None else secrets,
            "inputs": inputs or {}, "steps": {}, "needs": extra.get("needs", {}),
        }
        env = {"PATH": str(box / "bin") + ":" + os.environ["PATH"], "HOME": str(box), "LANG": "C.UTF-8", "TMPDIR": str(box),
               "GITHUB_REPOSITORY": REPO, "GITHUB_EVENT_PATH": str(box / "event.json"), "GITHUB_WORKSPACE": str(box / "work"),
               "GITHUB_ENV": str(box / "env"), "GITHUB_OUTPUT": str(box / "output"),
               "STUB_LOG": str(box / "log"), "STUB_RULES": str(box / "rules.json"), "STUB_NOW": str(now or "")}
        env.update({k: fill(v, context) for k, v in {**flow.get("env", {}), **job.get("env", {})}.items()})
        condition = lambda text: value(re.sub(r"^\$\{\{(.*)\}\}$", r"\1", str(text).strip(), flags=re.S), context)
        if "if" not in job or condition(job["if"]):
            for step in job["steps"]:
                if only and step["name"] != only or "if" in step and not condition(step["if"]):
                    continue
                (box / "output").write_text("")
                (box / "env").touch()
                mine = {**env, **dict(l.split("=", 1) for l in (box / "env").read_text().splitlines()),
                        **{k: fill(v, context) for k, v in step.get("env", {}).items()}}
                (box / "step.sh").write_text(fill(step["run"], context))
                self.ran.append(step["name"])
                try:
                    done = subprocess.run(["bash", "-e", str(box / "step.sh")], env=mine, cwd=box / "work", text=True,
                                          stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
                except OSError as e:  # what the runner says when a value is too long
                    self.ok, self.text = False, self.text + str(e)
                    break
                self.text += done.stdout
                if "id" in step:
                    context["steps"][step["id"]] = {"outputs": dict(l.split("=", 1) for l in (box / "output").read_text().splitlines())}
                if done.returncode:
                    self.ok = False
                    break
        self.outputs = {k: v["outputs"] for k, v in context["steps"].items()}
        self.left = {p.relative_to(box / "work").as_posix(): p.read_bytes() for p in (box / "work").rglob("*") if p.is_file()}
        if (box / "log").exists():
            self.calls = [json.loads(l) for l in (box / "log").read_text().splitlines()]

    def asked(self, pattern, tool="gh"):
        return [c for c in self.calls if c["tool"] == tool and re.search(pattern, c["line"], re.S)]

    def place(self, pattern):
        """Where in the row of calls the first one with this pattern stands."""
        return next(i for i, c in enumerate(self.calls) if re.search(pattern, c["line"], re.S))


def bug(link="https://github.com/%s/discussions/7" % REPO, log="[a.zip](https://github.com/user-attachments/files/1/a.zip)"):
    return "### Discussion link\r\n\r\n%s\r\n\r\n### What goes wrong\r\n\r\nIt stops.\r\n\r\n### Log files\r\n\r\n%s\r\n\r\n### Raspberry Pi\r\n\r\nPi 4" % (link, log)


FEATURE = "### Feature Description\r\n\r\nShow a clock.\r\n\r\n### Use Case\r\n\r\nTo see the time."


def issue(body, action="opened", labels=("bug",), sender=OUTSIDER, association="NONE"):
    return {"action": action, "sender": {"login": sender},
            "issue": {"number": 5, "body": body, "user": {"login": OUTSIDER}, "author_association": association,
                      "state": "open", "labels": [{"name": l} for l in labels]}}


LOCK = r"PUT \S*issues/5/lock|issues/5/lock.*PUT"
UNLOCK = r"DELETE \S*issues/5/lock"
SAVE = r"PUT \S*contents/removed|contents/removed.*PUT"
DELETE = r"issue delete 5"


def tracker(body="text", comment="Me too.", saved=False, first=()):
    """What gh answers about issue 5. first holds rules that come before these."""
    return [*first,
            {"call": r"^api repos/\S*contents/removed", **({"gives": {}} if saved else {"fails": "Not Found (HTTP 404)"})},
            {"call": r"^api .*issues/5/comments", "pages": [[{"user": {"login": OUTSIDER}, "created_at": "2027-02-01T00:00:00Z", "body": comment}]]},
            {"call": r"^api repos/\S*/issues/5$", "gives": {
                "number": 5, "title": "It stops", "user": {"login": OUTSIDER}, "author_association": "NONE",
                "created_at": "2027-02-01T00:00:00Z", "labels": [{"name": "bug"}], "html_url": "https://github.com/x", "body": body}}]


def saved(run):
    """The text of the file a run put into the archive."""
    call = run.asked(SAVE)[-1]
    sent = json.loads(call["sent"])
    return sent["message"], base64.b64decode(sent["content"]).decode()


class LogGate(unittest.TestCase):
    def gate(self, body, rules=None, **event):
        return Job("issue-log-gate.yml", "gate", "issues", issue(body, **event), tracker() if rules is None else rules)

    def test_a_report_with_a_log_stays(self):
        run = self.gate(bug())
        self.assertTrue(run.ok, run.text)
        self.assertEqual([], run.calls)

    def test_a_report_without_a_log_is_answered_locked_saved_and_deleted(self):
        for body in bug(log="_No response_"), "It does not work.", None:
            with self.subTest(body=body):
                run = self.gate(body)
                self.assertTrue(run.ok, run.text)
                self.assertLess(run.place("issue comment 5"), run.place("issue close 5"))
                self.assertLess(run.place("issue close 5"), run.place(LOCK))
                self.assertLess(run.place(LOCK), run.place(SAVE))
                self.assertLess(run.place(SAVE), run.place(DELETE))

    def test_an_edit_that_takes_the_log_out_is_judged(self):
        self.assertTrue(self.gate(bug(log="_No response_"), action="edited").asked(DELETE))

    def test_another_forms_issue_with_the_label_stays_when_its_author_edits_it(self):
        run = self.gate(FEATURE, action="edited", labels=("enhancement", "bug"))
        self.assertTrue(run.ok, run.text)
        self.assertEqual([], run.calls)

    def test_an_edit_by_another_person_and_a_members_report_are_not_judged(self):
        self.assertEqual([], self.gate(bug(log=""), action="edited", sender=OWNER).calls)
        self.assertEqual([], self.gate(bug(log=""), association="OWNER").calls)
        self.assertEqual([], self.gate(bug(log=""), labels=("bug", "gate-bypass")).ran)

    def test_a_report_the_other_gate_has_locked_gets_the_answer_too(self):
        # GitHub refuses a comment under a lock to the run's own token.
        locked = {"call": "^issue comment 5", "before": UNLOCK, "fails": "issue is locked (HTTP 403)"}
        run = self.gate(bug(link="", log=""), tracker(first=[locked]))
        self.assertTrue(run.ok, run.text)
        self.assertEqual(2, len(run.asked("issue comment 5")), run.text)
        self.assertLess(run.place(UNLOCK), run.place(LOCK))
        self.assertLess(run.place(LOCK), run.place(DELETE))

    def test_a_report_the_other_gate_closes_meanwhile_gets_the_answer_too(self):
        # gh leaves the comment of a close out when the issue is closed already.
        run = self.gate(bug(link="", log=""))
        self.assertTrue(run.ok, run.text)
        self.assertEqual(1, len(run.asked("issue comment 5")), run.text)
        self.assertNotIn("--comment", run.asked("issue close 5")[0]["line"])
        self.assertEqual([], run.asked(UNLOCK))

    def test_an_answer_that_is_refused_twice_ends_red(self):
        run = self.gate(bug(log=""), tracker(first=[{"call": "^issue comment 5", "fails": "Server Error (HTTP 502)"},
                                                    {"call": UNLOCK, "fails": "Not Found (HTTP 404)"}]))
        self.assertFalse(run.ok)
        self.assertEqual([], run.asked(DELETE))

    def test_a_long_report_and_long_comments_are_saved_whole(self):
        long, words = "\u4e2d" * 65536, "\u6587" * 65536
        run = self.gate(long, tracker(body=long, comment=words))
        self.assertTrue(run.ok, run.text)
        message, text = saved(run)
        self.assertEqual("Removed issue #5 of PadForge Embedded", message)
        self.assertIn(long, text)
        self.assertIn(words, text)
        self.assertTrue(run.asked(DELETE))

    def test_what_could_not_be_saved_is_not_deleted(self):
        for refused in SAVE, r"^api .*issues/5/comments", r"^api repos/\S*/issues/5$":
            with self.subTest(refused=refused):
                run = self.gate(bug(log=""), tracker(first=[{"call": refused, "fails": "Server Error (HTTP 502)"}]))
                self.assertFalse(run.ok)
                self.assertEqual([], run.asked(DELETE))


class DiscussionGate(unittest.TestCase):
    MISSING = {"call": "api graphql", "fails": "Could not resolve to a Discussion with the number of 7."}
    THERE = {"call": "api graphql", "gives": {"data": {"repository": {"discussion": {"id": "D", "number": 7}}}}}

    def gate(self, body, rules=(), **event):
        return Job("issue-discussion-gate.yml", "gate", "issues", issue(body, **event), rules)

    def test_a_report_with_a_link_stays(self):
        for answer in self.THERE, {"call": "api graphql", "fails": "Bad Gateway (HTTP 502)"}:
            run = self.gate(bug(), [answer])
            self.assertTrue(run.ok, run.text)
            self.assertEqual([], run.asked("issue close|lock"))

    def test_a_report_it_closes_is_locked(self):
        for body, rules in (bug(link="none"), []), ("It does not work.", []), (bug(), [self.MISSING]):
            with self.subTest(body=body):
                run = self.gate(body, rules)
                self.assertTrue(run.ok, run.text)
                self.assertEqual(1, len(run.asked(LOCK)))
                self.assertLess(run.place("issue close 5"), run.place(LOCK))

    def test_a_close_that_fails_locks_nothing(self):
        run = self.gate(bug(link="none"), [{"call": "issue close", "fails": "Bad Gateway (HTTP 502)"}])
        self.assertFalse(run.ok)
        self.assertEqual([], run.asked(LOCK))

    def test_another_forms_issue_with_the_label_stays_open(self):
        for action in "edited", "reopened":
            run = self.gate(FEATURE, action=action, labels=("enhancement", "bug"))
            self.assertTrue(run.ok, run.text)
            self.assertEqual([], run.calls)

    def test_an_edit_that_takes_the_link_out_is_judged(self):
        self.assertTrue(self.gate(bug(link="none"), action="edited").asked("issue close 5"))

    def test_a_long_report_is_judged(self):
        run = self.gate("\u4e2d" * 65000 + "\nhttps://github.com/%s/discussions/7" % REPO, [self.THERE])
        self.assertTrue(run.ok, run.text)
        self.assertEqual({"found": "true", "number": "7"}, run.outputs["extract"])


class DeviceMapping(unittest.TestCase):
    def gate(self, body):
        return Job("device-mapping-auto-reject.yml", "auto-reject", "issues", issue(body, labels=("device-mapping",)))

    def test_a_table_with_placeholders_is_rejected_and_a_filled_one_stays(self):
        long = "\u4e2d" * 65000
        for text in "", long:
            run = self.gate("| A | FILL IN |\n" + text)
            self.assertTrue(run.ok, run.text)
            self.assertLess(run.place("issue close 5"), run.place(LOCK))
            run = self.gate("| A | 3 |\nI have replaced every FILL IN placeholder\n" + text)
            self.assertTrue(run.ok, run.text)
            self.assertEqual([], run.calls)


class LockOnClose(unittest.TestCase):
    FLOW = "issue-lock-on-close.yml"

    def close(self, *rules, job="lock", action="closed"):
        return Job(self.FLOW, job, "issues", issue("", action=action), rules)

    def is_now(self, state, locked):
        return {"call": r"^api repos/\S*/issues/5( |$)", "gives": {"state": state, "locked": locked, "active_lock_reason": "spam" if locked else None}}

    def test_a_closed_issue_is_locked(self):
        run = self.close(self.is_now("closed", False))
        self.assertTrue(run.ok, run.text)
        self.assertEqual(1, len(run.asked(LOCK)))

    def test_an_issue_open_again_is_not_locked(self):
        run = self.close(self.is_now("open", False))
        self.assertTrue(run.ok, run.text)
        self.assertEqual([], run.asked(LOCK))

    def test_a_lock_that_is_there_stays(self):
        run = self.close(self.is_now("closed", True))
        self.assertTrue(run.ok, run.text)
        self.assertEqual([], run.asked(LOCK))

    def test_no_answer_locks_nothing_and_ends_red(self):
        run = self.close({"call": "issues/5", "fails": "Bad Gateway (HTTP 502)"})
        self.assertFalse(run.ok)
        self.assertEqual([], run.asked(LOCK))

    def test_a_reopened_issue_is_unlocked(self):
        run = self.close(self.is_now("open", True), job="unlock", action="reopened")
        self.assertTrue(run.ok, run.text)
        self.assertEqual(1, len(run.asked(UNLOCK)))

    def test_a_reopening_ends_the_lock_that_still_waits(self):
        flow = yaml.safe_load((HERE / "workflows" / self.FLOW).read_text(encoding="utf-8"))
        self.assertTrue(flow["concurrency"]["cancel-in-progress"])
        self.assertEqual("issue-lock-5", fill(flow["concurrency"]["group"], {"github": {"event": issue("")}}))


class LockNotice(unittest.TestCase):
    NOTICE = {"id": 40, "body": "Comments on locked threads do not surface in triage."}

    def lock(self, *pages, fails=None):
        event = issue("", action="locked")
        event["issue"]["active_lock_reason"] = "resolved"
        rule = {"call": "issues/5/comments", **({"fails": fails} if fails else {"pages": pages})}
        return Job("issue-lock-form-response.yml", "post-form-response", "issues", event, [rule])

    def test_the_notice_is_posted_once(self):
        other = {"id": 1, "body": "Me too."}
        self.assertTrue(self.lock([other]).asked("issue comment 5"))
        self.assertEqual([], self.lock([self.NOTICE]).asked("issue comment 5"))
        run = self.lock([other] * 30, [other, self.NOTICE])
        self.assertTrue(run.ok, run.text)
        self.assertEqual([], run.asked("issue comment 5"))

    def test_a_long_thread_with_two_notices_gets_no_third(self):
        run = self.lock(*[[self.NOTICE] * 30] * 6)
        self.assertTrue(run.ok, run.text)
        self.assertEqual([], run.asked("issue comment 5"))

    def test_no_answer_posts_nothing(self):
        run = self.lock(fails="Bad Gateway (HTTP 502)")
        self.assertFalse(run.ok)
        self.assertEqual([], run.asked("issue comment 5"))


class DiscussionPause(unittest.TestCase):
    OPENS = 1800248400  # January 18, 2027, midnight in New York
    ERASE = "deleteDiscussion"

    def talk(self, body="How?", comments=(), more=False):
        notice = {"id": "N", "createdAt": "2027-01-02T00:00:00Z", "body": "Paused.\n\n" + MARKER, "author": {"login": OWNER},
                  "replies": {"pageInfo": {"hasNextPage": False}, "nodes": []}}
        return {"id": "D", "number": 9, "title": "A question", "url": "https://github.com/x", "createdAt": "2027-01-02T00:00:00Z", "body": body,
                "locked": True, "authorAssociation": "NONE", "author": {"login": OUTSIDER}, "category": {"name": "Q&A"},
                "comments": {"pageInfo": {"hasNextPage": more}, "nodes": [notice, *comments]}}

    def rules(self, talk, *first):
        return [*first,
                {"call": r"^api repos/\S*contents/removed", "fails": "Not Found (HTTP 404)"},
                {"call": r"^api repos/\S*archive --jq", "gives": {"permissions": {"push": True}}},
                {"call": r"discussion\(number", "gives": {"data": {"repository": {"discussion": {"id": "D"}}}}},
                {"call": r"discussions\(first", "gives": {"data": {"repository": {"discussions": {"nodes": [talk] if talk else []}}}}},
                {"call": r"node\(id", "gives": {"data": {"node": talk}}}]

    def post(self, now, rules=None, talk=None, name="discussion", inputs=None):
        event = {"discussion": {"number": 9, "author_association": "NONE"}} if name == "discussion" else {}
        return Job("discussion-new-post-pause.yml", "pause", name, event, self.rules(talk or self.talk()) if rules is None else rules,
                   inputs=inputs, now=now)

    def sweep(self, talk, *first):
        return Job("discussion-new-post-pause.yml", "sweep", "schedule", {}, self.rules(talk, *first), now=self.OPENS + 9 * 86400)

    def test_before_the_opening_a_post_is_locked_saved_and_deleted(self):
        run = self.post(self.OPENS - 1)
        self.assertTrue(run.ok, run.text)
        self.assertLess(run.place("addDiscussionComment"), run.place("lockLockable"))
        self.assertLess(run.place("lockLockable"), run.place(SAVE))
        self.assertLess(run.place(SAVE), run.place(self.ERASE))

    def test_from_the_opening_on_a_post_stays(self):
        for now in self.OPENS, self.OPENS + 40 * 86400:
            run = self.post(now)
            self.assertTrue(run.ok, run.text)
            self.assertEqual([], run.calls)

    def test_a_run_by_hand_works_after_the_opening(self):
        run = self.post(self.OPENS + 1, name="workflow_dispatch", inputs={"discussion_number": "9", "delay_seconds": "1"})
        self.assertTrue(run.asked("lockLockable") and run.asked(self.ERASE), run.text)

    def test_the_sweep_still_ends_a_pause_after_the_opening(self):
        run = self.sweep(self.talk())
        self.assertTrue(run.ok, run.text)
        self.assertLess(run.place(SAVE), run.place(self.ERASE))

    def test_a_long_post_is_saved_whole(self):
        long = "\u4e2d" * 65536
        reply = {"id": "C", "createdAt": "2027-01-02T00:10:00Z", "body": "'\"$x\\n " + long, "author": None,
                 "replies": {"pageInfo": {"hasNextPage": False}, "nodes": []}}
        talk = self.talk(long, [reply])
        for run in self.post(self.OPENS - 1, talk=talk), self.sweep(talk):
            self.assertTrue(run.ok, run.text)
            message, text = saved(run)
            self.assertEqual("Removed discussion #9 of PadForge Embedded", message)
            self.assertIn(long + "\n\n## ghost", text)
            self.assertIn("'\"$x\\n " + long, text)
            self.assertNotIn(MARKER, text)
            self.assertTrue(run.asked(self.ERASE))

    def test_what_could_not_be_saved_is_not_deleted(self):
        refused = {"call": SAVE, "fails": "Server Error (HTTP 502)"}
        for talk, first in (self.talk(), [refused]), (self.talk(more=True), []), ({**self.talk(), "body": 5}, []):
            with self.subTest(first=first):
                run = self.post(self.OPENS - 1, rules=self.rules(talk, *first))
                self.assertFalse(run.ok)
                self.assertEqual([], run.asked(self.ERASE))
                self.assertEqual([], self.sweep(talk, *first).asked(self.ERASE))

    def test_the_two_copies_of_archive_are_the_same(self):
        flow = yaml.safe_load((HERE / "workflows" / "discussion-new-post-pause.yml").read_text(encoding="utf-8"))
        copies = {m for j in flow["jobs"].values() for s in j["steps"] for m in re.findall(r"^archive\(\) \{.*?^\}", s["run"], re.S | re.M)}
        self.assertEqual(1, len(copies))


class Sabbath(unittest.TestCase):
    NOON, EVENING = 1799514000, 1799539620  # Saturday, January 9, 2027, 12:00 and 19:07 in New York

    def run_at(self, now, job="lock", by_hand=True):
        return Job("sabbath-%s.yml" % job, job, "workflow_dispatch" if by_hand else "schedule", {}, inputs={"wait_for_midnight": by_hand}, now=now)

    def test_a_wait_longer_than_the_job_ends_at_once(self):
        for job, day in ("lock", 0), ("unlock", 86400):
            run = self.run_at(self.NOON + day, job)
            self.assertFalse(run.ok)
            self.assertIn("18:30", run.text)
            self.assertEqual([], run.calls)

    def test_the_schedules_first_run_waits_for_midnight(self):
        for job, day in ("lock", 0), ("unlock", 86400):
            run = self.run_at(self.EVENING + day, job, by_hand=False)
            self.assertTrue(run.ok, run.text)
            self.assertEqual("17580", run.asked("", "sleep")[0]["line"])
            self.assertTrue(run.asked("interaction-limits", "curl"))


class SourcesRelease(unittest.TestCase):
    STEP = "Release the source of the packages"
    PUBLISHED = r"^api repos/\S*/releases/tags/sources-"
    CREATE = r"^release create sources-"
    NONE = {"call": PUBLISHED, "fails": "Not Found (HTTP 404)"}

    def step(self, *rules):
        needs = {"program": {"outputs": {"commit_count": "9", "commit_short": "c", "package": "p", "archive_tag": "a"}}}
        return Job("build.yml", "image", "push", {}, rules, only=self.STEP, extra={"needs": needs}, files={
            "release/ffmpeg-1-source.tar.gz": "f", "release/steamkit2-1-source.tar.gz": "s",
            "release/image-sources.txt": "%s  1 https://x/a.dsc\n" % ("a" * 64),
            "work/tools/box-image/sources.sh": 'mkdir -p "$2" && echo tar > "$2/image-sources-debian.tar"\n'})

    def drafts(self, tag):
        return {"call": r"^api .*releases\?per_page", "pages": [
            [{"id": 1, "draft": True, "tag_name": "latest-v7-dev-staging-1"}, {"id": 2, "draft": False, "tag_name": tag}],
            [{"id": 3, "draft": True, "tag_name": tag}]]}

    def test_a_release_that_is_out_is_not_made_again(self):
        run = self.step({"call": self.PUBLISHED, "gives": {"id": 2}})
        self.assertTrue(run.ok, run.text)
        self.assertEqual([], run.asked("^release create"))
        self.assertRegex(run.outputs["sources"]["sources_tag"], "^sources-[0-9a-f]{12}$")

    def test_a_draft_does_not_count_and_goes_once_the_release_is_out(self):
        tag = self.step(self.NONE).outputs["sources"]["sources_tag"]
        run = self.step({"call": "^release view", "gives": "draft: true"}, self.NONE, self.drafts(tag))
        self.assertTrue(run.ok, run.text)
        self.assertEqual(1, len(run.asked(self.CREATE + ".*image-sources-debian.tar")))
        self.assertEqual(["3"], [re.search(r"releases/(\d+)", c["line"]).group(1) for c in run.asked("DELETE")])
        self.assertLess(run.place(r"releases\?per_page"), run.place(self.CREATE))
        self.assertLess(run.place(self.CREATE), run.place("DELETE"))

    def test_another_build_may_be_first(self):
        # Its release was still a draft when this build read the drafts, and it
        # keeps its number.
        tag = self.step(self.NONE).outputs["sources"]["sources_tag"]
        fails = {"call": self.CREATE, "fails": "Validation Failed (HTTP 422)"}
        run = self.step({**self.NONE, "before": self.CREATE}, {"call": self.PUBLISHED, "gives": {"id": 3}}, fails, self.drafts(tag))
        self.assertTrue(run.ok, run.text)
        self.assertEqual([], run.asked("DELETE"))
        self.assertFalse(self.step(self.NONE, fails).ok)

    def test_a_draft_that_cannot_be_removed_stops_nothing(self):
        tag = self.step(self.NONE).outputs["sources"]["sources_tag"]
        for refused in "DELETE", r"^api .*releases\?per_page":
            run = self.step(self.NONE, {"call": refused, "fails": "Bad Gateway (HTTP 502)"}, self.drafts(tag))
            self.assertTrue(run.ok, run.text)
            self.assertEqual(refused == "DELETE", bool(run.asked("DELETE")))


class Tokens(unittest.TestCase):
    """The two jobs that build run code of others: packages, their scripts and
    the image builder."""

    def test_only_the_steps_that_ask_github_have_the_token(self):
        jobs = yaml.safe_load((HERE / "workflows/build.yml").read_text(encoding="utf-8"))["jobs"]
        for job in "program", "image":
            self.assertNotIn("GH_TOKEN", jobs[job].get("env", {}))
            for step in jobs[job]["steps"]:
                with self.subTest(job=job, step=step["name"]):
                    asks = re.search(r"\bgh (release|api) ", step.get("run", "")) is not None
                    self.assertEqual(asks, "GH_TOKEN" in step.get("env", {}))
                    if step.get("uses", "").startswith("actions/checkout@"):
                        self.assertIs(step.get("with", {}).get("persist-credentials"), False)


class Latest(unittest.TestCase):
    """Commits a, b and c came in that order, and c is the branch's head."""

    def decide(self, published, mine):
        sha = {n: n * 40 for n in "abc"}
        told = lambda x, y: "ahead" if x < y else "identical" if x == y else "behind"
        rules = [{"call": "ref/heads/v7-dev", "gives": {"object": {"sha": sha["c"]}}},
                 {"call": "ref/tags/latest-v7-dev", "gives": {"object": {"sha": sha[published]}}},
                 *({"call": "compare/%s...%s" % (sha[x], sha[y]), "gives": {"status": told(x, y)}} for x in "abc" for y in "abc")]
        run = Job("build.yml", "latest", "push", {}, rules, only="Decide whether this commit should be published", extra={"sha": sha[mine]})
        self.assertTrue(run.ok, run.text)
        return run.outputs["decide"]["publish"] == "true"

    def test_whatever_the_order_the_newest_commit_ends_up_out(self):
        for order in itertools.permutations("abc"):
            published = "a"
            for mine in order:
                if self.decide(published, mine):
                    published = mine
            self.assertEqual("c", published, order)

    def test_no_build_that_waits_is_thrown_out(self):
        group = yaml.safe_load((HERE / "workflows/build.yml").read_text(encoding="utf-8"))["jobs"]["latest"]["concurrency"]
        self.assertEqual(("max", False), (group.get("queue"), group["cancel-in-progress"]))


class Release(unittest.TestCase):
    """The draft of version 7.0.0 from the build of commit c in the archive.
    What gh would download lies in its place from the start."""
    NAME, PACKAGE = "padforge-embedded-r9-ccccccc", "padforge-embedded-ccccccc-arm64"
    PAGE = "https://github.com/%s/releases" % REPO
    PACKAGES = "%s  https://x/a.dsc\n" % ("a" * 64)
    OUT, TAG = r"^api repos/\S*/releases/tags/v7\.0\.0 ", r"^api repos/\S*/git/ref/tags/v7\.0\.0 "
    DRAFTS, FILL, CREATE = r"^api .*releases\?per_page", r"^release upload v7\.0\.0 ", r"^release create v7\.0\.0 "
    CHANGES = r"^release (create|upload|edit|delete)|^api -X"

    def package(self, **other):
        text = {"VERSIONS": "box ccccccc\nversion 7.0.0\nbuild r9\n",
                "update.json": '{"feed": "https://api.github.com/repos/%s"}\n' % REPO,
                "notices/NOTICES": "ffmpeg-7.1.6-source.tar.gz,\nimage-sources-debian.tar and\nimage-sources.txt.\n"}
        text.update(other)
        packed = io.BytesIO()
        with tarfile.open(fileobj=packed, mode="w:gz") as t:
            for name, words in text.items():
                member = tarfile.TarInfo(self.PACKAGE + "/" + name)
                member.size = len(words)
                t.addfile(member, io.BytesIO(words.encode()))
        return packed.getvalue()

    def entry(self, address):
        said = hashlib.sha256(b"image").hexdigest()
        return (json.dumps({"os_list": [{"url": self.PAGE + "/download/" + address, "extract_sha256": said, "image_download_size": 5,
                                         "image_download_sha256": said}]}, indent=2) + "\n").encode()

    def files(self, **other):
        """What the archive and the release with the source have."""
        return {"work/dl/%s.tar.gz" % self.PACKAGE: self.package(**other),
                "work/dl/%s.img.zst" % self.NAME: b"image",
                "work/dl/%s.rpi-imager-manifest" % self.NAME: self.entry("archive-v7-dev/%s.img.zst" % self.NAME),
                "work/dl/%s-sources.txt" % self.NAME: "The files are at %s/tag/sources-0123456789ab\n%s" % (self.PAGE, self.PACKAGES),
                "work/release/image-sources.txt": "One package.\n" + self.PACKAGES,
                "work/release/image-sources-debian.tar": "tar", "work/release/ffmpeg-7.1.6-source.tar.gz": "source"}

    def due(self, files):
        """What the draft has to hold in the end, by name."""
        have = {"padforge-embedded.img.zst": b"image", self.PACKAGE + ".tar.gz": files["work/dl/%s.tar.gz" % self.PACKAGE],
                "padforge-embedded.rpi-imager-manifest": self.entry("v7.0.0/padforge-embedded.img.zst"),
                **{p[len("work/release/"):]: t.encode() for p, t in files.items() if p.startswith("work/release/")}}
        have["SHA256SUMS"] = "".join("%s  %s\n" % (hashlib.sha256(have[n]).hexdigest(), n) for n in sorted(have)).encode()
        return have

    def draft(self, files, *first, there=True, held=None, ref="main"):
        held = held or {n: hashlib.sha256(t).hexdigest() for n, t in self.due(files).items()}
        mine = {"id": 2, "draft": True, "tag_name": "v7.0.0"}
        rest = [{"id": 1, "draft": False, "tag_name": "v6.0.0"}, {"id": 3, "draft": True, "tag_name": "sources-0"}]
        return Job("release.yml", "draft", "workflow_dispatch", {}, [
            *first,
            {"call": "^release list", "gives": [{"tagName": t} for t in ("latest-v7-dev", "archive-v7-dev-2", "archive-v7-dev", "archive-trial")]},
            {"call": "^release view archive-v7-dev-2 ", "gives": {"assets": [{"name": "padforge-embedded-r8-bbbbbbb.img.zst"}]}},
            {"call": "^release view archive-v7-dev ", "gives": {"assets": [{"name": "padforge-embedded-r9-ccccccc-pi4.img.zst"}, {"name": self.NAME + ".img.zst"}]}},
            {"call": self.OUT, "fails": "Not Found (HTTP 404)"}, {"call": self.TAG, "fails": "Not Found (HTTP 404)"},
            {"call": self.DRAFTS, "pages": [rest, [mine]], **({} if there else {"after": self.CREATE})}, {"call": self.DRAFTS, "pages": [rest, []]},
            {"call": r"^api repos/\S*/releases/2 .*\.id$", "gives": {"assets": [{"id": 71}, {"id": 72}] if there else []}},
            {"call": r"^api repos/\S*/releases/2 ", "gives": {"assets": [{"name": n, "state": "uploaded", "digest": "sha256:" + d} for n, d in held.items()]}},
        ], files=files, extra={"ref": ref})

    def test_the_draft_gets_the_builds_files_with_an_address_of_its_own(self):
        files = self.files()
        run = self.draft(files)
        self.assertTrue(run.ok, run.text)
        self.assertEqual(self.due(files), {p[len("release/"):]: t for p, t in run.left.items() if p.startswith("release/")})
        self.assertTrue(run.asked("^release download archive-v7-dev .*%s" % self.NAME))
        self.assertTrue(run.asked("^release download sources-0123456789ab "))
        self.assertEqual([], run.asked(self.CREATE))
        for name in self.due(files):
            self.assertIn("release/" + name, run.asked(self.FILL)[0]["args"])
        # The files of an earlier run go first, and the draft is for this commit.
        self.assertEqual(["71", "72"], [c["line"].rsplit("/", 1)[1] for c in run.asked("DELETE .*releases/assets")])
        self.assertLess(run.place("DELETE .*releases/assets/72"), run.place(self.FILL))
        # A change that does not name the tag takes it off a draft.
        self.assertTrue(run.asked(r"PATCH .*releases/2 .*tag_name=v7\.0\.0 .*target_commitish=" + "c" * 40))

    def test_a_draft_that_is_not_there_is_made(self):
        run = self.draft(self.files(), there=False)
        self.assertTrue(run.ok, run.text)
        self.assertEqual(1, len(run.asked(self.CREATE + ".*--draft .*--target " + "c" * 40)))
        self.assertLess(run.place(self.CREATE), run.place(self.FILL))

    def test_a_release_that_is_out_is_left_alone(self):
        for first in ({"call": self.OUT, "gives": {"id": 5}}, {"call": self.TAG, "gives": {"object": {"sha": "a" * 40}}},
                      {"call": self.OUT, "fails": "Server Error (HTTP 502)"}, {"call": self.DRAFTS, "fails": "Server Error (HTTP 502)"}):
            with self.subTest(first=first):
                run = self.draft(self.files(), first)
                self.assertFalse(run.ok)
                self.assertEqual([], run.asked(self.CHANGES))

    def test_what_is_wrong_ends_the_run_before_the_draft(self):
        good = self.files()
        less = {p: t for p, t in good.items() if "ffmpeg" not in p}
        wrong = {"another image": {**good, "work/dl/%s.img.zst" % self.NAME: b"other"},
                 "the source of other packages": {**good, "work/release/image-sources.txt": self.PACKAGES.replace("a", "b")},
                 "no release with the source": {**good, "work/dl/%s-sources.txt" % self.NAME: self.PACKAGES},
                 "a file that NOTICES names is missing": less,
                 "another commit": self.files(VERSIONS="box ddddddd\nversion 7.0.0\nbuild r9\n"),
                 "another number": self.files(VERSIONS="box ccccccc\nversion 7.0.0\nbuild r8\n"),
                 "no version": self.files(VERSIONS="box ccccccc\nbuild r9\n"),
                 "another repository for updates": self.files(**{"update.json": '{"feed": "https://api.github.com/repos/a/b"}'})}
        for name, files in wrong.items():
            with self.subTest(name):
                run = self.draft(files)
                self.assertFalse(run.ok)
                self.assertEqual([], run.asked(self.CHANGES), run.text)

    def test_a_commit_without_a_build_and_another_branch_make_nothing(self):
        none = {"call": "^release view", "gives": {"assets": [{"name": "padforge-embedded-r8-bbbbbbb.img.zst"}]}}
        for run in self.draft(self.files(), none), self.draft(self.files(), ref="v7-dev"):
            self.assertFalse(run.ok)
            self.assertEqual(["Find the build of this commit"], run.ran)

    def test_a_draft_that_holds_something_else_ends_red(self):
        files = self.files()
        held = {n: hashlib.sha256(t).hexdigest() for n, t in self.due(files).items()}
        for other in {**held, "SHA256SUMS": "0" * 64}, {**held, "old.tar.gz": "0" * 64}, {n: d for n, d in held.items() if n != "image-sources.txt"}:
            self.assertFalse(self.draft(files, held=other).ok)


if __name__ == "__main__":
    unittest.main()
