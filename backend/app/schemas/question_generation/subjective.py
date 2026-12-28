from pydantic import BaseModel

class SingleSubjectiveQuestion(BaseModel):
    question_no: str
    bloom_level: str
    question: str
    answer_points: list[str]
    explanation: str | None = None

class SubjectiveOutput(BaseModel):
    subjective_questions: list[SingleSubjectiveQuestion]