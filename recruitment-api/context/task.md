# Recruitment task: new recruitment system (Candidate module)

Source: `context/task.pdf`

## 1. Background

The current recruitment process relies on a system written 25 years ago by interns. It runs on archaic technology, has rudimentary documentation and often hangs, so the recruitment department needs a new system.

Work should start with the **candidate module**. The new system must **temporarily keep data compatibility with the old one** until the old one is shut down completely.

## 2. Module: Candidate

The module should let employees of the recruitment department **add** and **browse** candidates.

### Candidate data

- First name
- Last name
- Email address (**must be unique**)
- Phone number
- Years of experience
- Additional recruiter notes
- Recruitment status: `new`, `in interviews`, `accepted`, `rejected`
- Date of consent to take part in the recruitment

### Project requirements

1. **Adding a candidate**
   - A candidate created in the new API must be automatically linked to one or more job offers. The candidate must have **at least one job offer** assigned (eventually there can be many) and contain all required data.
   - When a new candidate is created, the candidate must be **created in the old system at the same time** (Legacy API).
2. **Browsing candidates**
   - There can be as many as 1000 candidates for one position. **Pagination** is a business requirement.
3. **Tests** should cover the scenario of adding a candidate.
4. The project uses the **Express.js** framework, but another library or tool may be used.
5. The starter code is on GitHub: <https://github.com/masterborn/masterborn-backend-recruitment-task>. It should be cloned, and the solution shared in the author's own repository.

### Nice to have

1. Containerisation of the new application with **Docker** (the new API is to be deployed to the cloud in the future).

## 3. Terms

| Term | Meaning |
|---|---|
| New API | The project with the new application, which should contain the functionality described in the task. |
| Legacy API | The project with the old version of the application. **It must not be modified.** It is only necessary to keep compatibility with it when a candidate is created. Its documentation is in the README in the project subdirectory. |
| Job offer | The data model representing job advertisements, in the `JobOffer` table of the new API database. |

> Note: the footnote numbers (2) and (3) are swapped in the PDF (in the text, (2) stands next to job offers, and in the explanations next to Legacy API). The terms above are assigned according to their meaning.
