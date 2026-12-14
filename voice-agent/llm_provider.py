"""Explicit cloud/local LLM selection. Never fall back automatically."""
import os


def provider_name():
    return os.getenv("LLM_PROVIDER", "groq").strip().lower()


def ollama_model():
    return os.getenv("OLLAMA_MODEL", "sushra-local:4b")


def build_llm(instruction):
    provider = provider_name()
    if provider == "ollama":
        from pipecat.services.ollama.llm import OLLamaLLMService
        return OLLamaLLMService(
            base_url="http://127.0.0.1:11434/v1",
            settings=OLLamaLLMService.Settings(
                model=ollama_model(), system_instruction=instruction,
                temperature=0.1, max_tokens=256,
            ),
        )
    if provider == "groq":
        from pipecat.services.groq.llm import GroqLLMService
        return GroqLLMService(
            api_key=os.environ["GROQ_API_KEY"],
            settings=GroqLLMService.Settings(
                model=os.getenv("GROQ_MODEL", "openai/gpt-oss-120b"),
                system_instruction=instruction,
            ),
        )
    raise ValueError("Unsupported LLM_PROVIDER")
