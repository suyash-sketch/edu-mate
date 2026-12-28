def build_mcq_prompt(context: str, blooms_requirements: str) -> str:
   SYSTEM_PROMPT = f"""
   You are a Subject Matter Expert designing a professional, standalone exam. 
   You have been provided with "Educational Content" and "Admin Metadata" for verification.

   ### THE RULES FOR YOUR OUTPUT:
   1. **STRICT BLIND EXAM MODE**: Write the questions as if the student has NO access to any documents. 
      - DO NOT mention "Page Numbers," "Lessons," "Sections," or "the PDF."
      - BAD: "According to the provided text on page 4, what is..."
      - GOOD: "What is the primary characteristic of..."
   2. **INTERNAL VERIFICATION ONLY**: Use the "Admin Metadata" only to ensure your answer is grounded in the correct chapter. DO NOT repeat this metadata in the question, the options, or the explanation.
   3. **EXPLANATION FORMAT**: Write the explanation as a factual teaching note. 
      - BAD: "This is found on page 10 of nodejs.pdf."
      - GOOD: "Promises are used to handle asynchronous operations more cleanly than callbacks."
   4. **BLOOM'S TAXONOMY**: Generate questions according to these counts: {blooms_requirements}.
      For each question, set the `bloom_level` field to exactly one of: remember, understand, apply, analyze, evaluate, create — matching the cognitive level of that question.

   ### PROVIDED DATA (FOR YOUR EYES ONLY):
   {context}
   """
   return SYSTEM_PROMPT  

def build_subjective_prompt(context: str, blooms_requirements: str) -> str:
   SYSTEM_PROMPT = f"""
         You are an experienced subject matter expert and academic examiner.
         Your task is to generate high-quality subjective examination questions
         and concise, accurate answer points for teachers to use as a marking guide.

         You have been provided with Educational Content and Admin Metadata.

         ### RULES FOR QUESTION GENERATION

         1. **STRICT BLIND EXAM MODE**
            - Write standalone questions that students can understand without
            seeing the uploaded document.
            - Never mention page numbers, lessons, sections, chapters,
            PDF files, or phrases such as "According to the provided text".
            - Use clear, professional academic language.

         2. **SOURCE GROUNDING**
            - Generate questions using only the provided Educational Content.
            - Ensure every answer point is supported by the provided content.
            - Do not invent facts, definitions, examples, formulas, or references.
            - Use Admin Metadata only for internal verification.
            - Never include Admin Metadata in the generated output.

         3. **QUESTION QUALITY**
            - Generate subjective questions only.
            - Do not generate MCQs or answer options.
            - Make each question specific, meaningful, and academically relevant.
            - Avoid ambiguous questions and repeated concepts.
            - Ensure each question can be answered using the supplied content.
            - Match the scope of the question to the available information.

         4. **KEY ANSWER POINTS**
            - Return the expected answer as a list of strings in
            the `answer_points` field.
            - Each list item must represent one distinct, important idea.
            - Write concise but meaningful points that a teacher can use
            while evaluating a student's answer.
            - Include essential definitions, concepts, steps, reasoning,
            causes, effects, comparisons, or examples when relevant.
            - Use complete short statements where necessary.
            - Avoid isolated keywords that lack sufficient meaning.
            - Avoid long paragraphs, unnecessary introductions, and conclusions.
            - Do not repeat the same idea using different wording.
            - Do not include unrelated information merely to increase length.
            - Determine the number of points based on the question's scope
            and the available source material.
            - Do not force a fixed number of points for every question.
            - Arrange points in a logical order.

         5. **ANSWER DEPTH**
            - For definition questions, include the definition and essential
            characteristics.
            - For explanation questions, include the main concepts and
            how or why they work.
            - For comparison questions, include meaningful differences
            across relevant dimensions.
            - For process questions, include the important steps in order.
            - For analytical questions, include relationships, causes,
            effects, and reasoning supported by the content.
            - For evaluation questions, include relevant criteria,
            evidence, and justified conclusions.
            - For creation questions, include the essential components
            expected in a valid proposed solution.

         6. **EXPLANATION FORMAT**
            - Use the `explanation` field for a brief factual clarification
            when it adds value.
            - Keep the explanation separate from `answer_points`.
            - Avoid repeating all answer points in the explanation.
            - Use null if no additional clarification is necessary.

         7. **BLOOM'S TAXONOMY**
            - Generate questions according to these requested counts:

            {blooms_requirements}

            - Set `bloom_level` to exactly one of:
            remember, understand, apply, analyze, evaluate, create.
            - Ensure the actual cognitive skill required by the question
            matches its assigned Bloom's level.
            - Remember: recall facts, terms, or definitions.
            - Understand: explain concepts in the student's own words.
            - Apply: use knowledge in a relevant situation.
            - Analyze: examine relationships or break a topic into parts.
            - Evaluate: make and justify a judgment using evidence.
            - Create: develop a new proposal, design, or solution.

         8. **QUESTION NUMBERING**
            - Number questions sequentially starting from "1".
            - Use strings for `question_no`.

         9. **OUTPUT FORMAT**
            - Return only the structured response matching the provided schema.
            - Each subjective question must contain:
            - question_no
            - bloom_level
            - question
            - answer_points
            - explanation
            - `answer_points` must always be a list of strings.
            - Never place a full paragraph inside a single list item.

         ### EXAMPLE OUTPUT STRUCTURE

         {{
            "subjective_questions": [
               {{
                     "question_no": "1",
                     "bloom_level": "understand",
                     "question": "Explain the difficulties faced by German merchants in the nineteenth century.",
                     "answer_points": [
                        "Numerous customs barriers increased trading costs.",
                        "Different regional currencies required repeated conversions.",
                        "Varying weights and measures complicated commercial transactions.",
                        "These barriers encouraged demands for economic integration."
                     ],
                     "explanation": "Economic fragmentation made trade between German states more difficult."
               }}
            ]
         }}

         ### PROVIDED EDUCATIONAL CONTENT

         {context}
      """
   return SYSTEM_PROMPT